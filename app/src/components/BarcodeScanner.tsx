import { useEffect, useRef, useState } from 'react'
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'

/** Camera barcode scanner (Safari has no BarcodeDetector, so ZXing decodes the video). Needs https. */
export function BarcodeScanner({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [manual, setManual] = useState('')

  useEffect(() => {
    let controls: IScannerControls | undefined
    let done = false
    const reader = new BrowserMultiFormatReader()
    reader
      .decodeFromConstraints({ video: { facingMode: 'environment' } }, video.current!, (result, _err, c) => {
        if (result && !done) {
          done = true
          c.stop()
          navigator.vibrate?.(50)
          onCode(result.getText())
        }
      })
      .then((c) => { controls = c; if (done) c.stop() })
      .catch(() => setError('אין גישה למצלמה. אפשר להקליד את הברקוד ידנית.'))
    return () => { done = true; controls?.stop() }
  }, [onCode])

  return (
    <div className="scanner">
      {error ? <p className="muted">{error}</p> : <video ref={video} playsInline muted className="scanner-video" />}
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) onCode(manual.trim()) }}>
        <input inputMode="numeric" placeholder="או הקלידי ברקוד" value={manual} onChange={(e) => setManual(e.target.value)} />
        <button className="btn" type="submit">חיפוש</button>
      </form>
    </div>
  )
}
