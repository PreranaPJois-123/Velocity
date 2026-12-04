import { useOutletContext } from 'react-router-dom'
import type { Session } from './api'

export interface SessionCtx { s: Session; setS: (s: Session) => void; reload: () => void }
export const useSession = () => useOutletContext<SessionCtx>()
