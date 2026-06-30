import React, { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useProfileStore } from '../store/profileStore'
import { FingerprintConfig, ProxyConfig, FingerprintTemplate, MihomoProxyInfo, MihomoStatus } from '../../../shared/types'

interface FormData {
  name: string
  group: string
  proxy: ProxyConfig
  fingerprint: FingerprintConfig
}

function defaultFormData(): FormData {
  return {
    name: '',
    group: '默认',
    proxy: { type: 'direct', host: '', port: 0, useMihomo: false },
    fingerprint: {
      os: 'windows',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      screenWidth: 1920,
      screenHeight: 1080,
      screenDepth: 24,
      timezone: 'Asia/Shanghai',
      locale: 'zh-CN',
      languages: ['zh-CN', 'zh'],
      webglVendor: 'Google Inc.',
      webglRenderer: 'ANGLE (Intel, Intel(R) UHD Graphics Direct3D11 vs_5_0 ps_5_0)',
      fonts: ['Arial', 'Calibri', 'Consolas', 'Microsoft YaHei', 'Segoe UI', 'SimSun'],
      deviceMemory: 8,
      hardwareConcurrency: 8,
      canvasNoise: true,
      canvasNoiseLevel: 0.05,
      audioNoise: true,
      audioNoiseLevel: 0.0001,
      webRTCEnabled: false,
      doNotTrack: false,
      clientRectsNoise: false,
    },
  }
}

const TIMEZONES = [
  'UTC', 'Asia/Shanghai', 'Asia/Tokyo', 'Asia/Singapore', 'Asia/Hong_Kong',
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Moscow',
  'Australia/Sydney', 'Pacific/Auckland',
]

export default function ProfileFormPage() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const isEdit = !!id
  const { createProfile, updateProfile, fetchProfiles } = useProfileStore()

  const [form, setForm] = useState<FormData>(defaultFormData())
  const [activeTab, setActiveTab] = useState(0)
  const [saving, setSaving] = useState(false)
  const [templates, setTemplates] = useState<FingerprintTemplate[]>([])
  const [mihomoStatus, setMihomoStatus] = useState<MihomoStatus | null>(null)
  const [mihomoProxies, setMihomoProxies] = useState<MihomoProxyInfo[]>([])
  const [mihomoBusy, setMihomoBusy] = useState(false)
  const [delayResult, setDelayResult] = useState<string | null>(null)

  useEffect(() => {
    // Load templates
    window.electronAPI?.templateAPI?.list().then((res) => {
      if (res.success && res.data) setTemplates(res.data)
    })

    // Load existing profile if editing
    if (id) {
      window.electronAPI?.profileAPI?.get(id).then((res) => {
        if (res.success && res.data) {
          setForm({
            name: res.data.name,
            group: res.data.group,
            proxy: { ...res.data.proxy },
            fingerprint: { ...res.data.fingerprint },
          })
        } else {
          navigate('/')
        }
      })
    }
  }, [id])

  useEffect(() => {
    refreshMihomoStatus()
    refreshMihomoProxies()
    const cleanup = window.electronAPI?.onMihomoStatusChanged?.((status) => {
      setMihomoStatus(status)
    })
    return () => cleanup?.()
  }, [])

  async function handleSave() {
    if (!form.name.trim()) {
      alert('请输入 Profile 名称')
      return
    }
    setSaving(true)
    try {
      if (isEdit && id) {
        await updateProfile(id, form)
      } else {
        await createProfile(form)
      }
      navigate('/')
    } finally {
      setSaving(false)
    }
  }

  function applyTemplate(templateId: string) {
    const tpl = templates.find((t) => t.id === templateId)
    if (tpl) {
      setForm((prev) => ({ ...prev, fingerprint: { ...tpl.config } }))
    }
  }

  function updateFingerprint<K extends keyof FingerprintConfig>(key: K, value: FingerprintConfig[K]) {
    setForm((prev) => ({ ...prev, fingerprint: { ...prev.fingerprint, [key]: value } }))
  }

  function updateProxy<K extends keyof ProxyConfig>(key: K, value: ProxyConfig[K]) {
    setForm((prev) => ({ ...prev, proxy: { ...prev.proxy, [key]: value } }))
  }

  async function refreshMihomoStatus() {
    const res = await window.electronAPI?.mihomoAPI?.status?.()
    if (res?.success && res.data) setMihomoStatus(res.data)
  }

  async function refreshMihomoProxies() {
    const res = await window.electronAPI?.mihomoAPI?.proxies?.()
    if (res?.success && res.data) setMihomoProxies(res.data)
  }

  async function handleMihomoAction(action: 'start' | 'stop' | 'restart') {
    setMihomoBusy(true)
    try {
      const api = window.electronAPI?.mihomoAPI
      const res = await api?.[action]?.()
      if (res?.success && res.data) setMihomoStatus(res.data)
      if (res && !res.success) alert(res.error || 'mihomo 操作失败')
      await refreshMihomoProxies()
    } finally {
      setMihomoBusy(false)
    }
  }

  async function handleTestDelay() {
    const nodeName = form.proxy.mihomoNodeName || form.proxy.host || ''
    if (!nodeName) {
      setDelayResult('请先输入 mihomo 节点名或代理主机')
      return
    }
    setDelayResult('测速中...')
    const res = await window.electronAPI?.mihomoAPI?.testDelay?.(nodeName)
    if (res?.success) setDelayResult(`${res.data} ms`)
    else setDelayResult(res?.error || '测速失败')
  }

  const tabs = ['基本信息', '指纹配置', '代理配置']

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h2 className="text-xl font-bold text-gray-800 mb-6">
        {isEdit ? '编辑 Profile' : '新建 Profile'}
      </h2>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-gray-200">
        {tabs.map((tab, i) => (
          <button
            key={tab}
            onClick={() => setActiveTab(i)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === i
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Tab 0: Basic Info */}
      {activeTab === 0 && (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">名称 *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className="w-full px-3 py-2 border border-gray-300 rounded text-sm focus:outline-none focus:border-blue-500"
              placeholder="例如: 美区亚马逊、欧区谷歌..."
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">分组</label>
            <input
              type="text"
              value={form.group}
              onChange={(e) => setForm((prev) => ({ ...prev, group: e.target.value }))}
              className="w-full px-3 py-2 border border-gray-300 rounded text-sm focus:outline-none focus:border-blue-500"
              placeholder="默认"
            />
          </div>
        </div>
      )}

      {/* Tab 1: Fingerprint Config */}
      {activeTab === 1 && (
        <div className="space-y-5">
          {/* Template selector */}
          {templates.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">快速选择指纹模板</label>
              <div className="flex flex-wrap gap-2">
                {templates.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => applyTemplate(t.id)}
                    className="px-3 py-1.5 text-xs border border-gray-300 rounded hover:bg-blue-50 hover:border-blue-300"
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* OS */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">操作系统</label>
            <select
              value={form.fingerprint.os}
              onChange={(e) => updateFingerprint('os', e.target.value as any)}
              className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
            >
              <option value="windows">Windows</option>
              <option value="macos">macOS</option>
              <option value="linux">Linux</option>
            </select>
          </div>

          {/* UserAgent */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">User Agent</label>
            <input
              type="text"
              value={form.fingerprint.userAgent}
              onChange={(e) => updateFingerprint('userAgent', e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded text-sm font-mono text-xs focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Screen */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">屏幕宽度</label>
              <select
                value={form.fingerprint.screenWidth}
                onChange={(e) => updateFingerprint('screenWidth', Number(e.target.value))}
                className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
              >
                <option value="1920">1920</option>
                <option value="1366">1366</option>
                <option value="1440">1440</option>
                <option value="1536">1536</option>
                <option value="2560">2560</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">屏幕高度</label>
              <select
                value={form.fingerprint.screenHeight}
                onChange={(e) => updateFingerprint('screenHeight', Number(e.target.value))}
                className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
              >
                <option value="1080">1080</option>
                <option value="768">768</option>
                <option value="900">900</option>
                <option value="864">864</option>
                <option value="1440">1440</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">色深</label>
              <select
                value={form.fingerprint.screenDepth}
                onChange={(e) => updateFingerprint('screenDepth', Number(e.target.value))}
                className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
              >
                <option value="24">24 位</option>
                <option value="32">32 位</option>
              </select>
            </div>
          </div>

          {/* Timezone + Locale */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">时区</label>
              <select
                value={form.fingerprint.timezone}
                onChange={(e) => updateFingerprint('timezone', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">语言</label>
              <select
                value={form.fingerprint.locale}
                onChange={(e) => {
                  updateFingerprint('locale', e.target.value)
                  updateFingerprint('languages', [e.target.value, e.target.value.split('-')[0]])
                }}
                className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
              >
                <option value="en-US">English (US)</option>
                <option value="zh-CN">中文 (简体)</option>
                <option value="zh-TW">中文 (繁體)</option>
                <option value="ja-JP">日本語</option>
                <option value="ko-KR">한국어</option>
                <option value="en-GB">English (UK)</option>
                <option value="fr-FR">Français</option>
                <option value="de-DE">Deutsch</option>
              </select>
            </div>
          </div>

          {/* WebGL */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">WebGL Vendor</label>
              <input
                type="text"
                value={form.fingerprint.webglVendor}
                onChange={(e) => updateFingerprint('webglVendor', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">WebGL Renderer</label>
              <input
                type="text"
                value={form.fingerprint.webglRenderer}
                onChange={(e) => updateFingerprint('webglRenderer', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
              />
            </div>
          </div>

          {/* Device */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">设备内存 (GB)</label>
              <select
                value={form.fingerprint.deviceMemory}
                onChange={(e) => updateFingerprint('deviceMemory', Number(e.target.value))}
                className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
              >
                <option value={2}>2 GB</option>
                <option value={4}>4 GB</option>
                <option value={8}>8 GB</option>
                <option value={16}>16 GB</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">CPU 核心数</label>
              <select
                value={form.fingerprint.hardwareConcurrency}
                onChange={(e) => updateFingerprint('hardwareConcurrency', Number(e.target.value))}
                className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
              >
                <option value={2}>2 核</option>
                <option value={4}>4 核</option>
                <option value={8}>8 核</option>
                <option value={16}>16 核</option>
              </select>
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-3">
            <h4 className="text-sm font-medium text-gray-700">功能开关</h4>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.fingerprint.canvasNoise}
                  onChange={(e) => updateFingerprint('canvasNoise', e.target.checked)}
                  className="rounded"
                />
                Canvas 噪声
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.fingerprint.audioNoise}
                  onChange={(e) => updateFingerprint('audioNoise', e.target.checked)}
                  className="rounded"
                />
                Audio 噪声
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!form.fingerprint.webRTCEnabled}
                  onChange={(e) => updateFingerprint('webRTCEnabled', !e.target.checked)}
                  className="rounded"
                />
                禁用 WebRTC
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.fingerprint.doNotTrack}
                  onChange={(e) => updateFingerprint('doNotTrack', e.target.checked)}
                  className="rounded"
                />
                开启 Do Not Track
              </label>
            </div>
          </div>

          {/* Noise levels */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Canvas 噪声强度: {form.fingerprint.canvasNoiseLevel}
              </label>
              <input
                type="range"
                min="0.01"
                max="0.2"
                step="0.01"
                value={form.fingerprint.canvasNoiseLevel}
                onChange={(e) => updateFingerprint('canvasNoiseLevel', Number(e.target.value))}
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Audio 噪声强度: {form.fingerprint.audioNoiseLevel}
              </label>
              <input
                type="range"
                min="0.00001"
                max="0.001"
                step="0.00001"
                value={form.fingerprint.audioNoiseLevel}
                onChange={(e) => updateFingerprint('audioNoiseLevel', Number(e.target.value))}
                className="w-full"
              />
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Proxy Config */}
      {activeTab === 2 && (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">代理方式</label>
            <div className="flex flex-wrap gap-4">
              {(['direct', 'http', 'socks5'] as const).map((type) => (
                <label key={type} className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="proxyType"
                    checked={form.proxy.type === type && !form.proxy.useMihomo}
                    onChange={() => {
                      updateProxy('type', type)
                      updateProxy('useMihomo', false)
                    }}
                    className="accent-blue-600"
                  />
                  {type === 'direct' ? '无代理 (直连)' : type === 'http' ? 'HTTP 代理' : 'SOCKS5 代理'}
                </label>
              ))}
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="proxyType"
                  checked={form.proxy.useMihomo}
                  onChange={() => {
                    updateProxy('type', form.proxy.type === 'http' ? 'http' : 'socks5')
                    updateProxy('useMihomo', true)
                  }}
                  className="accent-blue-600"
                />
                mihomo 管理代理
              </label>
            </div>
          </div>

          {form.proxy.type !== 'direct' && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">主机地址</label>
                  <input
                    type="text"
                    value={form.proxy.host}
                    onChange={(e) => updateProxy('host', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
                    placeholder="127.0.0.1 或 proxy.example.com"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">端口</label>
                  <input
                    type="number"
                    value={form.proxy.port || ''}
                    onChange={(e) => updateProxy('port', Number(e.target.value))}
                    className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
                    placeholder="1080"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">用户名（可选）</label>
                  <input
                    type="text"
                    value={form.proxy.username || ''}
                    onChange={(e) => updateProxy('username', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">密码（可选）</label>
                  <input
                    type="password"
                    value={form.proxy.password || ''}
                    onChange={(e) => updateProxy('password', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
                  />
                </div>
              </div>
            </>
          )}

          {form.proxy.useMihomo && (
            <div className="border border-blue-100 bg-blue-50 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-blue-900">mihomo 状态</h4>
                  <p className="text-xs text-blue-700 mt-1">
                    {mihomoStatus?.running ? '运行中' : '未运行'}
                    {mihomoStatus?.version ? ` · ${mihomoStatus.version}` : ''}
                    {mihomoStatus?.activeProfileCount !== undefined ? ` · ${mihomoStatus.activeProfileCount} 个 Profile` : ''}
                  </p>
                  {mihomoStatus?.lastError && (
                    <p className="text-xs text-red-600 mt-1">{mihomoStatus.lastError}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={mihomoBusy}
                    onClick={() => handleMihomoAction(mihomoStatus?.running ? 'stop' : 'start')}
                    className="px-3 py-1.5 text-xs bg-blue-600 text-white rounded disabled:opacity-50"
                  >
                    {mihomoStatus?.running ? '停止' : '启动'}
                  </button>
                  <button
                    type="button"
                    disabled={mihomoBusy}
                    onClick={() => handleMihomoAction('restart')}
                    className="px-3 py-1.5 text-xs bg-white text-blue-700 border border-blue-200 rounded disabled:opacity-50"
                  >
                    重启
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">mihomo 节点名（可选）</label>
                <input
                  list="mihomo-proxies"
                  type="text"
                  value={form.proxy.mihomoNodeName || ''}
                  onChange={(e) => updateProxy('mihomoNodeName', e.target.value)}
                  className="w-full px-3 py-2 border border-blue-200 rounded text-sm bg-white"
                  placeholder="留空则用下方代理主机生成临时节点"
                />
                <datalist id="mihomo-proxies">
                  {mihomoProxies.map((proxy) => (
                    <option key={proxy.name} value={proxy.name}>{proxy.type}</option>
                  ))}
                </datalist>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={refreshMihomoProxies}
                  className="px-3 py-1.5 text-xs bg-white border border-blue-200 text-blue-700 rounded"
                >
                  刷新节点
                </button>
                <button
                  type="button"
                  onClick={handleTestDelay}
                  className="px-3 py-1.5 text-xs bg-white border border-blue-200 text-blue-700 rounded"
                >
                  测试延迟
                </button>
                {delayResult && <span className="text-xs text-gray-600">{delayResult}</span>}
              </div>

              <p className="text-xs text-blue-700">
                当前实现：打开 Profile 时分配本地 SOCKS5 端口，Electron session 绑定到该端口；mihomo 配置由主进程生成并管理。
              </p>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex justify-end gap-3 mt-8 pt-4 border-t border-gray-200">
        <button
          onClick={() => navigate('/')}
          className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800"
        >
          取消
        </button>
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-6 py-2 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? '保存中...' : '保存'}
        </button>
      </div>
    </div>
  )
}
