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

type MetricsData = {
  total_samples: number
  with_ground_truth: number
  with_output: number
  evaluable: number
  ground_truth_coverage: number
  output_coverage: number
  evaluation_coverage: number
  classification?: {
    accuracy: number
    precision: number
    recall: number
    f1_score: number
    support: number
    per_class: Record<string, { precision: number; recall: number; f1_score: number; support: number }>
    confusion_matrix: Record<string, Record<string, number>>
    labels: string[]
  }
  text_similarity?: {
    exact_match: number
    partial_match: number
    average_similarity: number
    support: number
  }
}

type Props = {
  datasetId: string
  datasetName: string
}

export default function MetricsPanel({ datasetId, datasetName }: Props) {
  const [metrics, setMetrics] = useState<MetricsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchMetrics()
  }, [datasetId])

  const fetchMetrics = async () => {
    setLoading(true)
    try {
      const response = await fetch(`${API}/api/v1/metrics/datasets/${datasetId}`)
      if (!response.ok) throw new Error('Failed to fetch metrics')
      const data = await response.json()
      setMetrics(data)
      setError(null)
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading(false)
    }
  }

  const exportMetrics = () => {
    if (!metrics) return
    
    const report = {
      dataset: datasetName,
      dataset_id: datasetId,
      exported_at: new Date().toISOString(),
      summary: {
        total_samples: metrics.total_samples,
        with_ground_truth: metrics.with_ground_truth,
        with_output: metrics.with_output,
        evaluable: metrics.evaluable,
        ground_truth_coverage: `${Math.round(metrics.ground_truth_coverage * 100)}%`,
        output_coverage: `${Math.round(metrics.output_coverage * 100)}%`,
      },
      classification: metrics.classification ? {
        accuracy: `${Math.round(metrics.classification.accuracy * 100)}%`,
        precision: `${Math.round(metrics.classification.precision * 100)}%`,
        recall: `${Math.round(metrics.classification.recall * 100)}%`,
        f1_score: `${Math.round(metrics.classification.f1_score * 100)}%`,
        support: metrics.classification.support,
        per_class: metrics.classification.per_class,
        confusion_matrix: metrics.classification.confusion_matrix,
      } : null,
      text_similarity: metrics.text_similarity,
    }
    
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `metrics_${datasetName}_${new Date().toISOString().split('T')[0]}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) {
    return <div style={{ padding: 40, textAlign: 'center', color: colors.gray[400] }}>Загрузка метрик...</div>
  }

  if (error) {
    return <div style={{ padding: 40, textAlign: 'center', color: colors.danger }}>{error}</div>
  }

  if (!metrics) return null

  return (
    <div style={{ padding: 24, overflow: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h3 style={{ margin: 0, fontSize: 18, color: colors.gray[700] }}>
          📊 Метрики качества: {datasetName}
        </h3>
        <button
          onClick={exportMetrics}
          style={{
            padding: '8px 16px',
            borderRadius: 8,
            border: `1px solid ${colors.gray[300]}`,
            background: 'white',
            cursor: 'pointer',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          📥 Экспорт JSON
        </button>
      </div>

      {/* Coverage Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
        <StatCard title="Всего семплов" value={metrics.total_samples} color={colors.primary} />
        <StatCard title="С ground truth" value={`${Math.round(metrics.ground_truth_coverage * 100)}%`} color={colors.success} />
        <StatCard title="С output" value={`${Math.round(metrics.output_coverage * 100)}%`} color={colors.warning} />
        <StatCard title="Оцениваемых" value={metrics.evaluable} color={colors.gray[600]} />
      </div>

      {/* Classification Metrics */}
      {metrics.classification && metrics.classification.support > 0 && (
        <div style={{ 
          background: colors.gray[50], 
          borderRadius: 12, 
          padding: 20, 
          marginBottom: 24,
          border: `1px solid ${colors.gray[200]}`,
        }}>
          <h4 style={{ margin: 0, marginBottom: 16, fontSize: 15, color: colors.gray[700] }}>
            🎯 Классификация ({metrics.classification.support} оценено)
          </h4>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
            <MetricBox label="Accuracy" value={metrics.classification.accuracy} />
            <MetricBox label="Precision" value={metrics.classification.precision} />
            <MetricBox label="Recall" value={metrics.classification.recall} />
            <MetricBox label="F1 Score" value={metrics.classification.f1_score} highlight />
          </div>

          {/* Per-class metrics */}
          {Object.keys(metrics.classification.per_class).length > 0 && (
            <div>
              <h5 style={{ margin: 0, marginBottom: 12, fontSize: 13, color: colors.gray[600] }}>
                По классам:
              </h5>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {Object.entries(metrics.classification.per_class).map(([label, m]) => (
                  <div key={label} style={{
                    background: 'white',
                    border: `1px solid ${colors.gray[200]}`,
                    borderRadius: 8,
                    padding: '8px 12px',
                    fontSize: 12,
                  }}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>{label}</div>
                    <div style={{ color: colors.gray[500] }}>
                      F1: {(m.f1_score * 100).toFixed(1)}% | {m.support} шт
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Confusion Matrix */}
          {metrics.classification.labels.length > 0 && metrics.classification.labels.length <= 10 && (
            <div style={{ marginTop: 20 }}>
              <h5 style={{ margin: 0, marginBottom: 12, fontSize: 13, color: colors.gray[600] }}>
                Confusion Matrix:
              </h5>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th style={{ padding: 8, background: colors.gray[100] }}>Факт \ Предсказ</th>
                      {metrics.classification.labels.map(l => (
                        <th key={l} style={{ padding: 8, background: colors.gray[100] }}>{l}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.classification.labels.map(actual => (
                      <tr key={actual}>
                        <td style={{ padding: 8, fontWeight: 600, background: colors.gray[50] }}>{actual}</td>
                        {metrics.classification!.labels.map(pred => {
                          const count = metrics.classification!.confusion_matrix[actual]?.[pred] || 0
                          const isCorrect = actual === pred
                          return (
                            <td key={pred} style={{
                              padding: 8,
                              textAlign: 'center',
                              background: isCorrect ? '#dcfce7' : count > 0 ? '#fee2e2' : 'white',
                              fontWeight: count > 0 ? 600 : 400,
                            }}>
                              {count}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Text Similarity Metrics */}
      {metrics.text_similarity && metrics.text_similarity.support > 0 && (
        <div style={{ 
          background: colors.gray[50], 
          borderRadius: 12, 
          padding: 20,
          border: `1px solid ${colors.gray[200]}`,
        }}>
          <h4 style={{ margin: 0, marginBottom: 16, fontSize: 15, color: colors.gray[700] }}>
            📝 Сходство текста ({metrics.text_similarity.support} оценено)
          </h4>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            <MetricBox label="Точное совпадение" value={metrics.text_similarity.exact_match} />
            <MetricBox label="Частичное совпадение" value={metrics.text_similarity.partial_match} />
            <MetricBox label="Средняя похожесть" value={metrics.text_similarity.average_similarity} />
          </div>
        </div>
      )}

      {metrics.evaluable === 0 && (
        <div style={{ 
          textAlign: 'center', 
          padding: 40, 
          color: colors.gray[400],
          background: colors.gray[50],
          borderRadius: 12,
        }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>📊</div>
          <div>Нет данных для оценки</div>
          <div style={{ fontSize: 13, marginTop: 8 }}>
            Для расчёта метрик нужны семплы с ground_truth и output
          </div>
        </div>
      )}
    </div>
  )
}

function StatCard({ title, value, color }: { title: string; value: string | number; color: string }) {
  return (
    <div style={{
      background: `${color}10`,
      borderRadius: 12,
      padding: 16,
      textAlign: 'center',
    }}>
      <div style={{ fontSize: 24, fontWeight: 700, color }}>{value}</div>
      <div style={{ fontSize: 11, color: colors.gray[500], marginTop: 4 }}>{title}</div>
    </div>
  )
}

function MetricBox({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  const percent = Math.round(value * 100)
  const barColor = percent >= 80 ? colors.success : percent >= 50 ? colors.warning : colors.danger
  
  return (
    <div style={{
      background: highlight ? `${colors.primary}10` : 'white',
      border: `1px solid ${highlight ? colors.primary : colors.gray[200]}`,
      borderRadius: 8,
      padding: 12,
    }}>
      <div style={{ fontSize: 11, color: colors.gray[500], marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: highlight ? colors.primary : colors.gray[700] }}>
        {percent}%
      </div>
      <div style={{ 
        height: 4, 
        background: colors.gray[200], 
        borderRadius: 2, 
        marginTop: 8,
        overflow: 'hidden',
      }}>
        <div style={{ 
          height: '100%', 
          width: `${percent}%`, 
          background: barColor,
          borderRadius: 2,
        }} />
      </div>
    </div>
  )
}
