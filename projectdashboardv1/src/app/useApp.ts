import { useAppState } from './useAppState'
import { useAppDerived } from './useAppDerived'
import { useAppEffects } from './useAppEffects'
import { useEntryActions } from './useEntryActions'
import { useAppNavigation } from './useAppNavigation'
import { useCaptureActions } from './useCaptureActions'
import { useActionBridge } from './useActionBridge'

/** All state, effects and actions of the app. The order of these hooks is the order in which effects run. */
export function useApp() {
  const state = useAppState()
  const derived = useAppDerived(state)
  const effects = useAppEffects({ ...state, ...derived })
  const entryActions = useEntryActions({ ...state, ...derived, ...effects })
  const navigation = useAppNavigation({ ...state, ...derived, ...effects, ...entryActions })
  const captureActions = useCaptureActions({ ...state, ...derived, ...effects, ...entryActions, ...navigation })
  useActionBridge({ ...state, ...derived, ...effects, ...entryActions, ...navigation, ...captureActions })

  return { ...state, ...derived, ...effects, ...entryActions, ...navigation, ...captureActions }
}

export type AppController = ReturnType<typeof useApp>
