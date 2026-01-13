import React, { useEffect, useState } from 'react'

const API = import.meta.env.VITE_API_URL || ''

const colors = {
  primary: '#667eea',
  primaryDark: '#764ba2',
  success: '#059669',
  danger: '#dc2626',
  warning: '#d97706',
  ai: '#8b5cf6',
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

type Dataset = {
  id: string
  name: string
  task_type: string
  created_at: string
}

type Stats = {
  total_samples: number
  with_output: number
  completion_rate: number
  tags: Record<string, number>
}

type DashboardData = {
  datasets: Array<Dataset & { stats?: Stats }>
  totals: {
    datasets: number
    samples: number
    completed: number
    pending: number
    completionRate: number
  }
}

export default function DashboardPanel() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedPeriod, setSelectedPeriod] = useState<'week' | 'month' | 'all'>('all')

  useEffect(() => {
    fetchDashboard()
  }, [])

  const fetchDashboard = async () => {
    setLoading(true)
    try {
      // Fetch all datasets
      const dsResponse = await fetch(`${API}/api/v1/datasets?limit=100`)
      const dsData = await dsResponse.json()
      const datasets = dsData.items || []
      
      // Fetch stats for each dataset
      const datasetsWithStats = await Promise.all(
        datasets.map(async (ds: Dataset) => {
          try {
            const statsResponse = await fetch(`${API}/api/v1/datasets/${ds.id}/stats`)
            const stats = await statsResponse.json()
            return { ...ds, stats }
          } catch {
            return ds
          }
        })
      )
      
      // Calculate totals
      let totalSamples = 0
      let totalCompleted = 0
      
      datasetsWithStats.forEach((ds: any) => {
        if (ds.stats) {
          totalSamples += ds.stats.total_samples || 0
          totalCompleted += ds.stats.with_output || 0
        }
      })
      
      setData({
        datasets: datasetsWithStats,
        totals: {
          datasets: datasets.length,
          samples: totalSamples,
          completed: totalCompleted,
          pending: totalSamples - totalCompleted,
          completionRate: totalSamples > 0 ? Math.round((totalCompleted / totalSamples) * 100) : 0,
        },
      })
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div style={{ 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center', 
        height: '100%',
        color: colors.gray[400],
      }}>
        Загрузка дашборда...
      </div>
    )
  }

  if (!data) return null

  return (
    <div style={{ 
      padding: 32, 
      background: colors.gray[50], 
      minHeight: '100%',
      overflow: 'auto',
    }}>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h2 style={{ 
          margin: 0, 
          fontSize: 28, 
          color: colors.gray[700],
          display: 'flex',
          alignItems: 'center',
          gap: 12,
        }}>
          📈 Дашборд руководителя
        </h2>
        <p style={{ margin: 0, marginTop: 8, color: colors.gray[500] }}>
          Общая статистика по всем датасетам
        </p>
      </div>

      {/* KPI Cards */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(4, 1fr)', 
        gap: 20, 
        marginBottom: 32 
      }}>
        <KPICard
          title="Датасетов"
          value={data.totals.datasets}
          icon="📊"
          color={colors.primary}
        />
        <KPICard
          title="Всего семплов"
          value={data.totals.samples.toLocaleString()}
          icon="📋"
          color={colors.ai}
        />
        <KPICard
          title="Размечено"
          value={data.totals.completed.toLocaleString()}
          icon="✅"
          color={colors.success}
          subtitle={`${data.totals.completionRate}% от всех`}
        />
        <KPICard
          title="Ожидает разметки"
          value={data.totals.pending.toLocaleString()}
          icon="⏳"
          color={colors.warning}
        />
      </div>

      {/* Progress Overview */}
      <div style={{ 
        background: 'white', 
        borderRadius: 16, 
        padding: 24, 
        marginBottom: 32,
        boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
      }}>
        <h3 style={{ margin: 0, marginBottom: 20, fontSize: 16, color: colors.gray[700] }}>
          📊 Общий прогресс разметки
        </h3>
        
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontWeight: 600 }}>{data.totals.completionRate}% завершено</span>
            <span style={{ color: colors.gray[500] }}>
              {data.totals.completed.toLocaleString()} / {data.totals.samples.toLocaleString()}
            </span>
          </div>
          <div style={{ 
            height: 32, 
            background: colors.gray[200], 
            borderRadius: 16, 
            overflow: 'hidden' 
          }}>
            <div style={{
              height: '100%',
              width: `${data.totals.completionRate}%`,
              background: `linear-gradient(90deg, ${colors.success}, ${colors.primary})`,
              borderRadius: 16,
              transition: 'width 0.5s',
            }} />
          </div>
        </div>

        {/* Mini chart simulation */}
        <div style={{ display: 'flex', gap: 4, justifyContent: 'space-between', marginTop: 24 }}>
          {[65, 72, 68, 80, 85, 78, data.totals.completionRate].map((val, i) => (
            <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{
                width: '100%',
                height: 60,
                background: colors.gray[100],
                borderRadius: 4,
                position: 'relative',
                overflow: 'hidden',
              }}>
                <div style={{
                  position: 'absolute',
                  bottom: 0,
                  width: '100%',
                  height: `${val}%`,
                  background: i === 6 ? colors.primary : colors.gray[300],
                  borderRadius: 4,
                }} />
              </div>
              <span style={{ fontSize: 10, color: colors.gray[400], marginTop: 4 }}>
                {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Сегодня'][i]}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Datasets Table */}
      <div style={{ 
        background: 'white', 
        borderRadius: 16, 
        padding: 24,
        boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
      }}>
        <h3 style={{ margin: 0, marginBottom: 20, fontSize: 16, color: colors.gray[700] }}>
          📋 Статус по датасетам
        </h3>
        
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${colors.gray[200]}` }}>
              <th style={{ textAlign: 'left', padding: '12px 8px', fontSize: 12, color: colors.gray[500] }}>
                Датасет
              </th>
              <th style={{ textAlign: 'left', padding: '12px 8px', fontSize: 12, color: colors.gray[500] }}>
                Тип
              </th>
              <th style={{ textAlign: 'right', padding: '12px 8px', fontSize: 12, color: colors.gray[500] }}>
                Семплов
              </th>
              <th style={{ textAlign: 'right', padding: '12px 8px', fontSize: 12, color: colors.gray[500] }}>
                Готово
              </th>
              <th style={{ padding: '12px 8px', fontSize: 12, color: colors.gray[500], width: 200 }}>
                Прогресс
              </th>
            </tr>
          </thead>
          <tbody>
            {data.datasets.map((ds: any) => {
              const rate = ds.stats?.completion_rate || 0
              return (
                <tr key={ds.id} style={{ borderBottom: `1px solid ${colors.gray[100]}` }}>
                  <td style={{ padding: '12px 8px', fontWeight: 500 }}>{ds.name}</td>
                  <td style={{ padding: '12px 8px' }}>
                    <span style={{
                      background: colors.gray[100],
                      padding: '4px 8px',
                      borderRadius: 4,
                      fontSize: 11,
                    }}>
                      {ds.task_type}
                    </span>
                  </td>
                  <td style={{ padding: '12px 8px', textAlign: 'right' }}>
                    {(ds.stats?.total_samples || 0).toLocaleString()}
                  </td>
                  <td style={{ padding: '12px 8px', textAlign: 'right', color: colors.success }}>
                    {(ds.stats?.with_output || 0).toLocaleString()}
                  </td>
                  <td style={{ padding: '12px 8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ 
                        flex: 1, 
                        height: 8, 
                        background: colors.gray[200], 
                        borderRadius: 4,
                        overflow: 'hidden',
                      }}>
                        <div style={{
                          height: '100%',
                          width: `${rate}%`,
                          background: rate >= 80 ? colors.success : rate >= 50 ? colors.warning : colors.danger,
                          borderRadius: 4,
                        }} />
                      </div>
                      <span style={{ 
                        fontSize: 12, 
                        fontWeight: 600, 
                        color: rate >= 80 ? colors.success : colors.gray[600],
                        minWidth: 40,
                      }}>
                        {rate}%
                      </span>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {data.datasets.length === 0 && (
          <div style={{ textAlign: 'center', padding: 40, color: colors.gray[400] }}>
            Датасетов пока нет
          </div>
        )}
      </div>
    </div>
  )
}

function KPICard({ 
  title, 
  value, 
  icon, 
  color, 
  subtitle 
}: { 
  title: string
  value: string | number
  icon: string
  color: string
  subtitle?: string
}) {
  return (
    <div style={{
      background: 'white',
      borderRadius: 16,
      padding: 24,
      boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
      border: `1px solid ${colors.gray[100]}`,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
        <div>
          <div style={{ fontSize: 13, color: colors.gray[500], marginBottom: 8 }}>{title}</div>
          <div style={{ fontSize: 32, fontWeight: 700, color }}>{value}</div>
          {subtitle && (
            <div style={{ fontSize: 12, color: colors.gray[400], marginTop: 4 }}>{subtitle}</div>
          )}
        </div>
        <div style={{ 
          fontSize: 32, 
          width: 56, 
          height: 56, 
          background: `${color}15`,
          borderRadius: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          {icon}
        </div>
      </div>
    </div>
  )
}
