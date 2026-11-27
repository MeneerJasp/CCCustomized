// cccustomized ccc856ceb6d3f54
import type { Register } from 'claude-code'

import { registerBackdrop } from './backdrop'
import { registerState } from './state'

// Order matters: state loads first (outermost session.start), so every later hook reads loaded atoms.
export const register: Register = on => {
  registerState(on)
  registerBackdrop(on)
}
