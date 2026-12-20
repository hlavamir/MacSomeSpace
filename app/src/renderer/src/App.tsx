import type { ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import Header from './components/Header'
import StatusBar from './components/StatusBar'
import Browse from './routes/Browse'
import Welcome from './routes/Welcome'
import { ScanProvider } from './scan-context'

export default function App(): ReactNode {
  return (
    <ScanProvider>
      <div className="app">
        <Header />
        <main className="body">
          <Routes>
            <Route path="/" element={<Welcome />} />
            <Route path="/browse" element={<Browse />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <StatusBar />
      </div>
    </ScanProvider>
  )
}
