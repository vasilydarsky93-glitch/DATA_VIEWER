import React, { useEffect, useState } from 'react'

const API = import.meta.env.VITE_API_URL || ''

const colors = {
  primary: '#667eea',
  success: '#059669',
  danger: '#dc2626',
  warning: '#d97706',
  gray: {
    50: '#f9fafb',
    100: '#f3f4f6',
    200: '#e5e7eb',
    300: '#d1d5db',
    400: '#9ca3af',
    500: '#6b7280',
    600: '#4b5563',
    700: '#374151',
  }
}

type Version = {
  id: string
  version_number: number
  name: string
  description?: string
  total_samples: number
  samples_with_output: number
  samples_with_tags: number
  created_at: string
  created_by?: string
}

type Change = {
  id: string
  sample_id: string
  field_name: string
  old_value: any
  new_value: any
  changed_at: string
  changed_by?: string
  change_source?: string
}

type Props = {
  datasetId: string
  datasetName: string
  onRefresh: () => void
}

export default function VersionsPanel({ datasetId, datasetName, onRefresh }: Props) {
  const [versions, setVersions] = useState<Version[]>([])
  const [changes, setChanges] = useState<Change[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [activeTab, setActiveTab] = useState<'versions' | 'history'>('versions')
  
  // Create form
  const [versionName, setVersionName] = useState('')
  const [versionDesc, setVersionDesc] = useState('')

  useEffect(() => {
    fetchVersions()
    fetchHistory()
  }, [datasetId])

  const fetchVersions = async () => {
    try {
      const response = await fetch(`${API}/api/v1/versions/datasets/${datasetId}`)
      const data = await response.json()
      setVersions(data.versions || [])
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  const fetchHistory = async () => {
    try {
      const response = await fetch(`${API}/api/v1/versions/datasets/${datasetId}/history?limit=50`)
      const data = await response.json()
      setChanges(data.changes || [])
    } catch (e) {
      console.error(e)
    }
  }

  const createVersion = async () => {
    if (!versionName.trim()) return
    
    setCreating(true)
    try {
      const response = await fetch(`${API}/api/v1/versions/datasets/${datasetId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: versionName,
          description: versionDesc,
        }),
      })
      
      if (!response.ok) throw new Error('Failed to create version')
      
      setVersionName('')
      setVersionDesc('')
      fetchVersions()
    } catch (e) {
      console.error(e)
    } finally {
      setCreating(false)
    }
  }

  const rollback = async (versionId: string, versionName: string) => {
    if (!confirm(`Откатить датасет к версии "${versionName}"? Все текущие изменения будут перезаписаны.`)) {
      return
    }
    
    try {
      const response = await fetch(`${API}/api/v1/versions/datasets/${datasetId}/rollback/${versionId}`, {
        method: 'POST',
      })
      
      if (!response.ok) throw new Error('Failed to rollback')
      
      const result = await response.json()
      alert(result.message)
      onRefresh()
    } catch (e) {
      console.error(e)
      alert('Ошибка отката')
    }
  }

  return (
    <div style={{ padding: 24, overflow: 'auto' }}>
      <h3 style={{ margin: 0, marginBottom: 20, fontSize: 18, color: colors.gray[700] }}>
        📜 Версионирование: {datasetName}
      </h3>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        <button
          onClick={() => setActiveTab('versions')}
          style={{
            padding: '8px 16px',
            borderRadius: 6,
            border: `1px solid ${activeTab === 'versions' ? colors.primary : colors.gray[300]}`,
            background: activeTab === 'versions' ? colors.primary : 'white',
            color: activeTab === 'versions' ? 'white' : colors.gray[600],
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          📦 Версии ({versions.length})
        </button>
        <button
          onClick={() => setActiveTab('history')}
          style={{
            padding: '8px 16px',
            borderRadius: 6,
            border: `1px solid ${activeTab === 'history' ? colors.primary : colors.gray[300]}`,
            background: activeTab === 'history' ? colors.primary : 'white',
            color: activeTab === 'history' ? 'white' : colors.gray[600],
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          📝 История изменений
        </button>
      </div>

      {activeTab === 'versions' && (
        <>
          {/* Create Version */}
          <div style={{ 
            background: colors.gray[50], 
            borderRadius: 12, 
            padding: 20, 
            marginBottom: 24,
            border: `2px dashed ${colors.gray[300]}`,
          }}>
            <h4 style={{ margin: 0, marginBottom: 12, fontSize: 14 }}>➕ Создать снимок версии</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr auto', gap: 12, alignItems: 'end' }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, marginBottom: 4, color: colors.gray[500] }}>
                  Название версии
                </label>
                <input
                  type="text"
                  value={versionName}
                  onChange={e => setVersionName(e.target.value)}
                  placeholder="v1.0, Релиз, etc."
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 6,
                    border: `1px solid ${colors.gray[300]}`,
                    fontSize: 13,
                    boxSizing: 'border-box',
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, marginBottom: 4, color: colors.gray[500] }}>
                  Описание (опционально)
                </label>
                <input
                  type="text"
                  value={versionDesc}
                  onChange={e => setVersionDesc(e.target.value)}
                  placeholder="Что изменилось..."
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 6,
                    border: `1px solid ${colors.gray[300]}`,
                    fontSize: 13,
                    boxSizing: 'border-box',
                  }}
                />
              </div>
              <button
                onClick={createVersion}
                disabled={creating || !versionName.trim()}
                style={{
                  padding: '8px 20px',
                  borderRadius: 6,
                  border: 'none',
                  background: creating ? colors.gray[400] : colors.primary,
                  color: 'white',
                  fontWeight: 600,
                  cursor: creating ? 'not-allowed' : 'pointer',
                  fontSize: 13,
                }}
              >
                {creating ? '...' : '📸 Сохранить'}
              </button>
            </div>
          </div>

          {/* Versions List */}
          {loading ? (
            <div style={{ textAlign: 'center', padding: 40, color: colors.gray[400] }}>Загрузка...</div>
          ) : versions.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: colors.gray[400] }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>📦</div>
              Версий пока нет. Создайте первый снимок.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {versions.map((v, idx) => (
                <div
                  key={v.id}
                  style={{
                    border: `1px solid ${idx === 0 ? colors.success : colors.gray[200]}`,
                    borderRadius: 10,
                    padding: 16,
                    background: idx === 0 ? '#f0fdf4' : 'white',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <span style={{ fontWeight: 600, fontSize: 15 }}>{v.name}</span>
                        {idx === 0 && (
                          <span style={{
                            background: colors.success,
                            color: 'white',
                            padding: '2px 8px',
                            borderRadius: 8,
                            fontSize: 10,
                          }}>
                            Последняя
                          </span>
                        )}
                      </div>
                      {v.description && (
                        <div style={{ fontSize: 13, color: colors.gray[500], marginBottom: 8 }}>
                          {v.description}
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 16, fontSize: 12, color: colors.gray[500] }}>
                        <span>📊 {v.total_samples} семплов</span>
                        <span>✓ {v.samples_with_output} с output</span>
                        <span>🏷️ {v.samples_with_tags} с тегами</span>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 11, color: colors.gray[400], marginBottom: 8 }}>
                        {new Date(v.created_at).toLocaleString()}
                      </div>
                      {idx > 0 && (
                        <button
                          onClick={() => rollback(v.id, v.name)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 6,
                            border: `1px solid ${colors.warning}`,
                            background: '#fef3c7',
                            color: colors.warning,
                            cursor: 'pointer',
                            fontSize: 12,
                            fontWeight: 500,
                          }}
                        >
                          ↩️ Откатить
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {activeTab === 'history' && (
        <div>
          {changes.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: colors.gray[400] }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>📝</div>
              История изменений пуста
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {changes.map(c => (
                <div
                  key={c.id}
                  style={{
                    border: `1px solid ${colors.gray[200]}`,
                    borderRadius: 8,
                    padding: 12,
                    fontSize: 13,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontWeight: 500 }}>
                      Семпл #{c.sample_id.slice(0, 8)} • {c.field_name}
                    </span>
                    <span style={{ fontSize: 11, color: colors.gray[400] }}>
                      {new Date(c.changed_at).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, fontSize: 12 }}>
                    {c.old_value && (
                      <span style={{ 
                        background: '#fee2e2', 
                        padding: '2px 6px', 
                        borderRadius: 4,
                        textDecoration: 'line-through',
                      }}>
                        {JSON.stringify(c.old_value).slice(0, 50)}
                      </span>
                    )}
                    <span>→</span>
                    <span style={{ 
                      background: '#dcfce7', 
                      padding: '2px 6px', 
                      borderRadius: 4 
                    }}>
                      {JSON.stringify(c.new_value).slice(0, 50)}
                    </span>
                  </div>
                  {c.change_source && (
                    <div style={{ fontSize: 11, color: colors.gray[400], marginTop: 4 }}>
                      Источник: {c.change_source}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
