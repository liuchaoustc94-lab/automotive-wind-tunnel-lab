import { Routes, Route } from 'react-router'
import { Toaster } from 'sonner'
import Home from './pages/Home'

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
      </Routes>
      <Toaster theme="dark" position="bottom-center" richColors closeButton />
    </>
  )
}
