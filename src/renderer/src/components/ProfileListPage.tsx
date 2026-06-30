import React, { useEffect, useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useProfileStore } from '../store/profileStore'

export default function ProfileListPage() {
  const navigate = useNavigate()
  const {
    profiles,
    runningWindows,
    loading,
    error,
    searchQuery,
    selectedGroup,
    fetchProfiles,
    deleteProfile,
    duplicateProfile,
    openWindow,
    closeWindow,
    refreshWindows,
    setSearchQuery,
    setSelectedGroup,
    updateWindowState,
  } = useProfileStore()

  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)

  // Load profiles on mount
  useEffect(() => {
    fetchProfiles()
    refreshWindows()
  }, [])

  // Subscribe to window state changes
  useEffect(() => {
    const cleanup = window.electronAPI?.onWindowStateChanged?.((data) => {
      updateWindowState(data.profileId, data.status)
    })
    return () => {
      if (cleanup) cleanup()
    }
  }, [])

  // Compute groups
  const groups = useMemo(() => {
    const gs = new Set(profiles.map((p) => p.group))
    return ['全部', ...Array.from(gs)]
  }, [profiles])

  // Filter profiles
  const filteredProfiles = useMemo(() => {
    let result = profiles
    if (selectedGroup && selectedGroup !== '全部') {
      result = result.filter((p) => p.group === selectedGroup)
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      result = result.filter((p) => p.name.toLowerCase().includes(q))
    }
    return result
  }, [profiles, selectedGroup, searchQuery])

  async function handleDelete(id: string) {
    await deleteProfile(id)
    setDeleteConfirm(null)
  }

  function formatTime(ts: number | null): string {
    if (!ts) return '从未使用'
    const diff = Date.now() - ts
    if (diff < 60000) return '刚刚'
    if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
    if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
    return `${Math.floor(diff / 86400000)} 天前`
  }

  function getStatusInfo(profileId: string) {
    const isRunning = runningWindows.has(profileId)
    return {
      running: isRunning,
      label: isRunning ? '运行中' : '已停止',
      color: isRunning ? 'bg-green-500' : 'bg-gray-400',
    }
  }

  function getProxyLabel(profile: any): string {
    if (profile.proxy?.useMihomo) return 'mihomo'
    if (profile.proxy?.type === 'socks5') return 'SOCKS5'
    if (profile.proxy?.type === 'http') return 'HTTP'
    return '直连'
  }

  // Loading state
  if (loading && profiles.length === 0) {
    return (
      <div className="p-6 max-w-6xl mx-auto">
        <h2 className="text-xl font-bold mb-6">Profile 管理</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-white rounded-lg p-5 shadow animate-pulse">
              <div className="h-5 bg-gray-200 rounded w-3/4 mb-3"></div>
              <div className="h-4 bg-gray-200 rounded w-1/2 mb-2"></div>
              <div className="h-4 bg-gray-200 rounded w-2/3"></div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // Error state
  if (error && profiles.length === 0) {
    return (
      <div className="p-6 max-w-6xl mx-auto">
        <h2 className="text-xl font-bold mb-6">Profile 管理</h2>
        <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
          <p className="text-red-600 mb-3">加载失败: {error}</p>
          <button
            onClick={() => fetchProfiles()}
            className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 text-sm"
          >
            重试
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-xl font-bold text-gray-800">Profile 管理</h2>
        <p className="text-sm text-gray-500 mt-1">
          共 {profiles.length} 个 Profile，{runningWindows.size} 个正在运行
        </p>
      </div>

      {/* Search + Group tabs */}
      <div className="flex items-center gap-4 mb-4">
        <input
          type="text"
          placeholder="搜索 Profile..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="flex-1 px-3 py-2 border border-gray-300 rounded text-sm focus:outline-none focus:border-blue-500"
        />
        <button
          onClick={() => navigate('/new')}
          className="px-4 py-2 bg-blue-600 text-white rounded text-sm hover:bg-blue-700 whitespace-nowrap"
        >
          ＋ 新建 Profile
        </button>
      </div>

      {/* Group tabs */}
      <div className="flex gap-2 mb-4 overflow-x-auto">
        {groups.map((g) => (
          <button
            key={g}
            onClick={() => setSelectedGroup(g === '全部' ? null : g)}
            className={`px-3 py-1 rounded text-sm whitespace-nowrap ${
              (g === '全部' && !selectedGroup) || g === selectedGroup
                ? 'bg-blue-100 text-blue-700 font-medium'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {/* Empty state */}
      {filteredProfiles.length === 0 && (
        <div className="bg-white rounded-lg border-2 border-dashed border-gray-300 p-12 text-center">
          {searchQuery || selectedGroup ? (
            <p className="text-gray-500">没有匹配的 Profile</p>
          ) : (
            <>
              <p className="text-gray-500 mb-3">还没有创建任何 Profile</p>
              <button
                onClick={() => navigate('/new')}
                className="px-6 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
              >
                创建第一个 Profile
              </button>
            </>
          )}
        </div>
      )}

      {/* Profile grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredProfiles.map((profile) => {
          const status = getStatusInfo(profile.id)
          return (
            <div
              key={profile.id}
              className="bg-white rounded-lg shadow-sm border border-gray-200 hover:shadow-md transition-shadow"
            >
              <div className="p-5">
                {/* Header */}
                <div className="flex items-start justify-between mb-3">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-gray-800 truncate">{profile.name}</h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {profile.group} · {profile.fingerprint?.os || '?'}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                      status.running ? 'bg-green-50 text-green-700' : 'bg-gray-50 text-gray-500'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${status.color}`}></span>
                    {status.label}
                  </span>
                </div>

                {/* Details */}
                <div className="text-xs text-gray-500 space-y-1 mb-4">
                  <div className="flex justify-between">
                    <span>代理</span>
                    <span className="text-gray-700">{getProxyLabel(profile)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>屏幕</span>
                    <span className="text-gray-700">
                      {profile.fingerprint?.screenWidth}×{profile.fingerprint?.screenHeight}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>上次使用</span>
                    <span className="text-gray-700">{formatTime(profile.lastUsedAt)}</span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex gap-2">
                  {status.running ? (
                    <button
                      onClick={() => closeWindow(profile.id)}
                      className="flex-1 px-3 py-1.5 bg-yellow-50 text-yellow-700 border border-yellow-200 rounded text-xs hover:bg-yellow-100"
                    >
                      关闭窗口
                    </button>
                  ) : (
                    <button
                      onClick={() => openWindow(profile.id)}
                      className="flex-1 px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 rounded text-xs hover:bg-blue-100"
                    >
                      打开窗口
                    </button>
                  )}
                  <button
                    onClick={() => navigate(`/edit/${profile.id}`)}
                    className="px-3 py-1.5 bg-gray-50 text-gray-600 border border-gray-200 rounded text-xs hover:bg-gray-100"
                  >
                    编辑
                  </button>
                  <button
                    onClick={() => duplicateProfile(profile.id)}
                    className="px-3 py-1.5 bg-gray-50 text-gray-600 border border-gray-200 rounded text-xs hover:bg-gray-100"
                  >
                    复制
                  </button>
                  <button
                    onClick={() => setDeleteConfirm(profile.id)}
                    className="px-3 py-1.5 bg-red-50 text-red-600 border border-red-200 rounded text-xs hover:bg-red-100"
                  >
                    删除
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Delete confirm modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-sm mx-4 shadow-xl">
            <h3 className="font-semibold text-gray-800 mb-2">确认删除</h3>
            <p className="text-sm text-gray-600 mb-4">
              确定要删除这个 Profile 吗？此操作不可撤销。
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800"
              >
                取消
              </button>
              <button
                onClick={() => handleDelete(deleteConfirm)}
                className="px-4 py-2 text-sm bg-red-600 text-white rounded hover:bg-red-700"
              >
                删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
