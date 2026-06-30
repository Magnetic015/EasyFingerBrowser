import React from 'react'
import { HashRouter, Routes, Route, Link, useLocation } from 'react-router-dom'
import ProfileListPage from './components/ProfileListPage'
import ProfileFormPage from './components/ProfileFormPage'

function Sidebar() {
  const location = useLocation()
  const isActive = (path: string) => location.pathname === path

  return (
    <aside className="w-56 bg-gray-900 text-white flex flex-col h-screen">
      <div className="p-4 border-b border-gray-700">
        <h1 className="text-lg font-bold tracking-tight">EasyFingerBrowser</h1>
        <p className="text-xs text-gray-400 mt-1">指纹浏览器管理</p>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        <Link
          to="/"
          className={`flex items-center gap-2 px-3 py-2 rounded text-sm ${
            isActive('/') ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-800'
          }`}
        >
          <span>📋</span>
          <span>Profile 列表</span>
        </Link>

        <Link
          to="/new"
          className={`flex items-center gap-2 px-3 py-2 rounded text-sm ${
            isActive('/new') ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-800'
          }`}
        >
          <span>➕</span>
          <span>新建 Profile</span>
        </Link>
      </nav>

      <div className="p-3 border-t border-gray-700 text-xs text-gray-500">
        v0.1.0
      </div>
    </aside>
  )
}

export default function App() {
  return (
    <HashRouter>
      <div className="flex h-screen bg-gray-100">
        <Sidebar />
        <main className="flex-1 overflow-auto">
          <Routes>
            <Route path="/" element={<ProfileListPage />} />
            <Route path="/new" element={<ProfileFormPage />} />
            <Route path="/edit/:id" element={<ProfileFormPage />} />
          </Routes>
        </main>
      </div>
    </HashRouter>
  )
}
