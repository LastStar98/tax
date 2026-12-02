import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)

// 저장된 작업을 불러온 뒤, 지금 엔진·규칙·설정으로 분류를 다시 계산한다 (사람이 확정한 것은 유지)
import { useStore } from './store/store'
const start = () => { useStore.getState().syncIndustries(); useStore.getState().rerun() }
if (useStore.persist.hasHydrated()) start()
else useStore.persist.onFinishHydration(start)
