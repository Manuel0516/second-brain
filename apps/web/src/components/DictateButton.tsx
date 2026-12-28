import { useEffect, useRef, useState } from 'react'

interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult:
    | ((event: {
        resultIndex: number
        results: ArrayLike<
          ArrayLike<{ transcript: string }> & { isFinal: boolean }
        >
      }) => void)
    | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

function recognizer() {
  const scope = window as unknown as Record<
    string,
    (new () => Recognition) | undefined
  >
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition
}

const PROBLEMS: Record<string, string> = {
  'not-allowed': 'Allow the microphone for this site to dictate.',
  'audio-capture': 'No microphone was found.',
}
const UNAVAILABLE =
  'This browser could not turn speech into text. Try Chrome, Edge or Safari, or the microphone on your phone keyboard.'

/**
 * Speech to text with the browser's own recognizer: no assistant involved.
 * Renders nothing where the browser has none.
 */
export function DictateButton({ onText }: { onText: (text: string) => void }) {
  const [listening, setListening] = useState(false)
  const [heard, setHeard] = useState('')
  const [error, setError] = useState('')
  const active = useRef<Recognition | null>(null)
  const onTextRef = useRef(onText)
  useEffect(() => {
    onTextRef.current = onText
  }, [onText])
  useEffect(
    () => () => {
      const recognition = active.current
      active.current = null
      recognition?.stop()
    },
    [],
  )

  const Recognizer = recognizer()
  if (!Recognizer) return null

  const stop = () => {
    const recognition = active.current
    active.current = null
    setListening(false)
    // The words still being recognized arrive after this.
    recognition?.stop()
  }
  const start = () => {
    const recognition = new Recognizer()
    recognition.lang = navigator.language
    // ponytail: Android repeats earlier words in continuous mode; short runs do not.
    recognition.continuous = !/android/i.test(navigator.userAgent)
    recognition.interimResults = true
    recognition.onresult = (event) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const text = event.results[i][0].transcript.trim()
        if (!event.results[i].isFinal) interim += `${text} `
        else if (text) onTextRef.current(`${text} `)
      }
      setHeard(interim)
    }
    recognition.onerror = ({ error: reason }) => {
      // A silence is normal while thinking; `onend` starts listening again.
      if (reason === 'no-speech' || reason === 'aborted') return
      setError(PROBLEMS[reason] ?? UNAVAILABLE)
      if (active.current === recognition) stop()
    }
    recognition.onend = () => {
      setHeard('')
      if (active.current !== recognition) return
      try {
        recognition.start()
      } catch {
        stop()
      }
    }
    try {
      recognition.start()
    } catch {
      setError(UNAVAILABLE)
      return
    }
    active.current = recognition
    setError('')
    setListening(true)
  }

  return (
    <>
      <button
        type="button"
        className={`btn${listening ? ' primary' : ''}`}
        aria-pressed={listening}
        onClick={listening ? stop : start}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="7.5" y="2.5" width="5" height="9" rx="2.5" />
          <path d="M4.5 9.5a5.5 5.5 0 0011 0M10 15v2.5" />
        </svg>
        {listening ? 'Stop' : 'Dictate'}
      </button>
      {(listening || error) && (
        <span className="dictate-status" role={error ? 'alert' : 'status'}>
          {error || heard || 'Listening…'}
        </span>
      )}
    </>
  )
}
