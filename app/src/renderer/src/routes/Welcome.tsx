import { useEffect, useState, type ReactNode } from 'react'
import { useScan } from '../scan-context'

export default function Welcome(): ReactNode {
  const { pickAndScan, startScan, error } = useScan()
  const [home, setHome] = useState<string | null>(null)

  useEffect(() => {
    void window.api.homeDir().then(setHome)
  }, [])

  return (
    <div className="welcome">
      <h1>What's taking up space?</h1>
      <p>Choose a folder. MacSomeSpace measures everything in it and shows the biggest items first.</p>
      <div className="welcome-actions">
        <button className="primary" onClick={() => void pickAndScan()}>
          Choose Folder…
        </button>
        {home && <button onClick={() => void startScan(home)}>Scan Home Folder</button>}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  )
}
