import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react'
import Keychain, {
  ACCESS_CONTROL,
  BIOMETRY_TYPE,
  SECURITY_LEVEL,
  STORAGE_TYPE,
} from 'nitro-keychain'
import { Platform } from 'nitro-ui-core'

export type PickerId = 'access' | 'sync' | 'security' | 'storage'

export interface PickerConfig {
  id: PickerId
  title: string
  values: string[]
  labels: string[]
  descriptions: string[]
  selected: number
  onSelect: (index: number) => void
}

const ACCESS_CONTROL_OPTIONS = ['None', 'Passcode', 'Password']
const ACCESS_CONTROL_OPTIONS_ANDROID = ['None', 'Passcode']
const ACCESS_CONTROL_MAP: (ACCESS_CONTROL | null)[] = [
  null,
  ACCESS_CONTROL.DEVICE_PASSCODE,
  ACCESS_CONTROL.APPLICATION_PASSWORD,
  ACCESS_CONTROL.BIOMETRY_CURRENT_SET,
]
const ACCESS_CONTROL_MAP_ANDROID: (ACCESS_CONTROL | null)[] = [
  null,
  ACCESS_CONTROL.DEVICE_PASSCODE,
  ACCESS_CONTROL.BIOMETRY_CURRENT_SET,
]

const SECURITY_LEVEL_OPTIONS = ['Any', 'Software', 'Hardware']
const SECURITY_LEVEL_MAP: SECURITY_LEVEL[] = [
  SECURITY_LEVEL.ANY,
  SECURITY_LEVEL.SECURE_SOFTWARE,
  SECURITY_LEVEL.SECURE_HARDWARE,
]

const SECURITY_STORAGE_OPTIONS = [
  'Best',
  'AES_CBC',
  'AES_GCM',
  'AES_GCM_NO_AUTH',
  'RSA',
]
const SECURITY_STORAGE_LABELS = [
  'Automatic',
  'AES-CBC',
  'AES-GCM',
  'AES-GCM · no auth',
  'RSA',
]
const SECURITY_STORAGE_MAP: (STORAGE_TYPE | null)[] = [
  null,
  STORAGE_TYPE.AES_CBC,
  STORAGE_TYPE.AES_GCM,
  STORAGE_TYPE.AES_GCM_NO_AUTH,
  STORAGE_TYPE.RSA,
]

const CLOUD_SYNC_OPTIONS = ['Default', 'Disabled', 'Enabled']
const CLOUD_SYNC_MAP: (boolean | undefined)[] = [undefined, false, true]

export interface WorkbenchState {
  isIOS: boolean
  accessControl: ACCESS_CONTROL | undefined
  cloudSync: boolean | undefined
  securityLevel: SECURITY_LEVEL
  storage: STORAGE_TYPE | undefined
  cloudSyncVersion: number
  pickers: Record<PickerId, PickerConfig>
}

const WorkbenchContext = createContext<WorkbenchState | null>(null)

export function WorkbenchProvider({ children }: PropsWithChildren) {
  const isIOS = Platform.OS === 'ios'
  const [biometryType, setBiometryType] = useState<BIOMETRY_TYPE | null>(null)
  const [selectedAccessControlIndex, setSelectedAccessControlIndex] = useState(0)
  const [selectedSecurityIndex, setSelectedSecurityIndex] = useState(0)
  const [selectedStorageIndex, setSelectedStorageIndex] = useState(0)
  const [selectedCloudSyncIndex, setSelectedCloudSyncIndex] = useState(0)
  const [cloudSyncVersion, setCloudSyncVersion] = useState(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    Keychain.getSupportedBiometryType()
      .then((result) => {
        if (mounted.current) {
          setBiometryType(result)
        }
      })
      .catch(() => {
        // Unavailable biometrics leave the manual options usable.
      })
    return () => {
      mounted.current = false
    }
  }, [])

  const selectCloudSync = useCallback((index: number) => {
    setSelectedCloudSyncIndex(index)
    setCloudSyncVersion((v) => v + 1)
  }, [])

  const accessValues = isIOS ? ACCESS_CONTROL_OPTIONS : ACCESS_CONTROL_OPTIONS_ANDROID
  const accessMap = isIOS ? ACCESS_CONTROL_MAP : ACCESS_CONTROL_MAP_ANDROID
  const clampedAccessIndex = Math.min(
    selectedAccessControlIndex,
    (biometryType ? accessValues.length : accessValues.length - 1)
  )

  const pickers = useMemo<Record<PickerId, PickerConfig>>(
    () => ({
      access: {
        id: 'access',
        title: 'Access control',
        values: biometryType ? [...accessValues, biometryType] : accessValues,
        labels: biometryType
          ? [...accessValues, biometryType.replace('ID', ' ID')]
          : accessValues,
        descriptions: [
          'No additional authentication.',
          'Require the device passcode.',
          ...(isIOS ? ['Use an application-provided password.'] : []),
          ...(biometryType ? ['Require the current enrolled biometrics.'] : []),
        ],
        selected: clampedAccessIndex,
        onSelect: setSelectedAccessControlIndex,
      },
      sync: {
        id: 'sync',
        title: 'iCloud sync',
        values: CLOUD_SYNC_OPTIONS,
        labels: CLOUD_SYNC_OPTIONS,
        descriptions: [
          'Use the library default (off).',
          'Store only on this device.',
          'Allow synchronization through iCloud Keychain.',
        ],
        selected: selectedCloudSyncIndex,
        onSelect: selectCloudSync,
      },
      security: {
        id: 'security',
        title: 'Security level',
        values: SECURITY_LEVEL_OPTIONS,
        labels: SECURITY_LEVEL_OPTIONS,
        descriptions: [
          'Use the available security level.',
          'Require software protection or better.',
          'Require hardware-backed key storage.',
        ],
        selected: selectedSecurityIndex,
        onSelect: setSelectedSecurityIndex,
      },
      storage: {
        id: 'storage',
        title: 'Cipher storage',
        values: SECURITY_STORAGE_OPTIONS,
        labels: SECURITY_STORAGE_LABELS,
        descriptions: [
          'Let Keychain select the cipher.',
          'Legacy AES-CBC encryption.',
          'AES-GCM with authentication.',
          'AES-GCM without authentication.',
          'Asymmetric RSA encryption.',
        ],
        selected: selectedStorageIndex,
        onSelect: setSelectedStorageIndex,
      },
    }),
    [
      isIOS,
      biometryType,
      accessValues,
      clampedAccessIndex,
      selectedCloudSyncIndex,
      selectCloudSync,
      selectedSecurityIndex,
      selectedStorageIndex,
    ]
  )

  const value = useMemo<WorkbenchState>(
    () => ({
      isIOS,
      accessControl: accessMap[clampedAccessIndex] || undefined,
      cloudSync: CLOUD_SYNC_MAP[selectedCloudSyncIndex],
      securityLevel: SECURITY_LEVEL_MAP[selectedSecurityIndex],
      storage: SECURITY_STORAGE_MAP[selectedStorageIndex] || undefined,
      cloudSyncVersion,
      pickers,
    }),
    [
      isIOS,
      accessMap,
      clampedAccessIndex,
      selectedCloudSyncIndex,
      selectedSecurityIndex,
      selectedStorageIndex,
      cloudSyncVersion,
      pickers,
    ]
  )

  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>
}

export function useWorkbenchState(): WorkbenchState {
  const ctx = useContext(WorkbenchContext)
  if (!ctx) {
    throw new Error('useWorkbenchState must be used inside WorkbenchProvider')
  }
  return ctx
}
