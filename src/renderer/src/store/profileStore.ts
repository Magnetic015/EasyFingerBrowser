import { create } from 'zustand'
import { Profile, CreateProfileInput, RunningWindow } from '../../../shared/types'

interface ProfileStore {
  profiles: Profile[]
  runningWindows: Map<string, string>
  loading: boolean
  error: string | null
  selectedGroup: string | null
  searchQuery: string
}

interface ProfileActions {
  fetchProfiles: (group?: string) => Promise<void>
  createProfile: (data: CreateProfileInput) => Promise<Profile | null>
  updateProfile: (id: string, data: Partial<Profile>) => Promise<Profile | null>
  deleteProfile: (id: string) => Promise<void>
  duplicateProfile: (id: string) => Promise<void>
  openWindow: (id: string) => Promise<void>
  closeWindow: (id: string) => Promise<void>
  refreshWindows: () => Promise<void>
  setSearchQuery: (q: string) => void
  setSelectedGroup: (g: string | null) => void
  updateWindowState: (profileId: string, status: string) => void
}

type ProfileStoreType = ProfileStore & ProfileActions

export const useProfileStore = create<ProfileStoreType>((set, get) => ({
  profiles: [],
  runningWindows: new Map(),
  loading: false,
  error: null,
  selectedGroup: null,
  searchQuery: '',

  fetchProfiles: async (group?: string) => {
    set({ loading: true, error: null })
    try {
      const res = await window.electronAPI.profileAPI.list(group || undefined)
      if (res.success) {
        set({ profiles: res.data || [], loading: false })
      } else {
        set({ error: res.error || 'Failed to fetch profiles', loading: false })
      }
    } catch (e: any) {
      set({ error: String(e), loading: false })
    }
  },

  createProfile: async (data: CreateProfileInput) => {
    try {
      const res = await window.electronAPI.profileAPI.create(data)
      if (res.success && res.data) {
        await get().fetchProfiles()
        return res.data
      } else {
        set({ error: res.error || 'Failed to create profile' })
        return null
      }
    } catch (e: any) {
      set({ error: String(e) })
      return null
    }
  },

  updateProfile: async (id: string, data: Partial<Profile>) => {
    try {
      const res = await window.electronAPI.profileAPI.update(id, data)
      if (res.success && res.data) {
        await get().fetchProfiles()
        return res.data
      } else {
        set({ error: res.error || 'Failed to update profile' })
        return null
      }
    } catch (e: any) {
      set({ error: String(e) })
      return null
    }
  },

  deleteProfile: async (id: string) => {
    try {
      await window.electronAPI.profileAPI.delete(id)
      await get().fetchProfiles()
    } catch (e: any) {
      set({ error: String(e) })
    }
  },

  duplicateProfile: async (id: string) => {
    try {
      await window.electronAPI.profileAPI.duplicate(id)
      await get().fetchProfiles()
    } catch (e: any) {
      set({ error: String(e) })
    }
  },

  openWindow: async (id: string) => {
    try {
      const res = await window.electronAPI.windowAPI.open(id)
      if (!res.success) {
        set({ error: res.error || 'Failed to open window' })
        return
      }
      set((state) => {
        const newMap = new Map(state.runningWindows)
        newMap.set(id, 'running')
        return { runningWindows: newMap, error: null }
      })
    } catch (e: any) {
      set({ error: String(e) })
    }
  },

  closeWindow: async (id: string) => {
    try {
      const res = await window.electronAPI.windowAPI.close(id)
      if (!res.success) {
        set({ error: res.error || 'Failed to close window' })
        return
      }
      set((state) => {
        const newMap = new Map(state.runningWindows)
        newMap.delete(id)
        return { runningWindows: newMap, error: null }
      })
    } catch (e: any) {
      set({ error: String(e) })
    }
  },

  refreshWindows: async () => {
    try {
      const res = await window.electronAPI.windowAPI.list()
      if (res.success && res.data) {
        const newMap = new Map<string, string>()
        for (const w of res.data) {
          newMap.set(w.profileId, 'running')
        }
        set({ runningWindows: newMap })
      }
    } catch {
      // silent
    }
  },

  setSearchQuery: (q: string) => set({ searchQuery: q }),
  setSelectedGroup: (g: string | null) => set({ selectedGroup: g }),

  updateWindowState: (profileId: string, status: string) => {
    set((state) => {
      const newMap = new Map(state.runningWindows)
      if (status === 'running') {
        newMap.set(profileId, 'running')
      } else {
        newMap.delete(profileId)
      }
      return { runningWindows: newMap }
    })
  },
}))
