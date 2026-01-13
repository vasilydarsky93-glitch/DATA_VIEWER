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

type ABTest = {
  id: string
  name: string
  description?: string
  dataset_id: string
  status: string
  task_type: string
  models: string[]
  winner?: string
  results?: Record<string, any>
  created_at: string
  completed_at?: string
}

type ModelConfig = {
  name: string
  provider: string
  model: string
  api_key: string
  base_url: string
  temperature: number
}

type Props = {
  datasetId: string
  datasetName: string
  samples: any[]
}

export default function ABTestPanel({ datasetId, datasetName, samples }: Props) {
  const [tests, setTests] = useState<ABTest[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [selectedTest, setSelectedTest] = useState<ABTest | null>(null)
  
  // Form state
  const [testName, setTestName] = useState('')
  const [taskType, setTaskType] = useState('all')
  const [sampleLimit, setSampleLimit] = useState(20)
  const [models, setModels] = useState<ModelConfig[]>([
    { name: 'GPT-4o-mini', provider: 'openai', model: 'gpt-4o-mini', api_key: '', base_url: '', temperature: 0.3 },
    { name: 'GPT-4o', provider: 'openai', model: 'gpt-4o', api_key: '', base_url: '', temperature: 0.3 },
  ])
  const [selectedExamples, setSelectedExamples] = useState<string[]>([])

  useEffect(() => {
    fetchTests()
  }, [datasetId])

  const fetchTests = async () => {
    setLoading(true)
    try {
      const response = await fetch(`${API}/api/v1/ab-tests?dataset_id=${datasetId}`)
      const data = await response.json()
      setTests(data.tests || [])
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  const createTest = async () => {
    if (!testName.trim() || models.length < 2) return
    
    setCreating(true)
    try {
      const response = await fetch(`${API}/api/v1/ab-tests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: testName,
          dataset_id: datasetId,
          models: models,
          task_type: taskType,
          sample_limit: sampleLimit,
          example_sample_ids: selectedExamples,
        }),
      })
      
      if (!response.ok) throw new Error('Failed to create test')
      
      setShowCreate(false)
      setTestName('')
      fetchTests()
      
      // Poll for results
      setTimeout(fetchTests, 5000)
      setTimeout(fetchTests, 15000)
      setTimeout(fetchTests, 30000)
    } catch (e) {
      console.error(e)
    } finally {
      setCreating(false)
    }
  }

  const updateModel = (index: number, field: keyof ModelConfig, value: string | number) => {
    setModels(prev => prev.map((m, i) => i === index ? { ...m, [field]: value } : m))
  }

  const addModel = () => {
    setModels(prev => [...prev, { 
      name: `Модель ${prev.length + 1}`, 
      provider: 'openai', 
      model: 'gpt-4o-mini', 
      api_key: '', 
      base_url: '',
      temperature: 0.3 
    }])
  }

  const removeModel = (index: number) => {
    if (models.length > 2) {
      setModels(prev => prev.filter((_, i) => i !== index))
    }
  }

  return (
    <div style={{ padding: 24, overflow: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h3 style={{ margin: 0, fontSize: 18, color: colors.gray[700] }}>
          ⚖️ A/B тестирование моделей
        </h3>
        <button
          onClick={() => setShowCreate(!showCreate)}
          style={{
            padding: '10px 20px',
            borderRadius: 8,
            border: 'none',
            background: `linear-gradient(135deg, ${colors.ai} 0%, ${colors.primaryDark} 100%)`,
            color: 'white',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          + Новый тест
        </button>
      </div>

      {/* Create Form */}
      {showCreate && (
        <div style={{ 
          background: colors.gray[50], 
          borderRadius: 12, 
          padding: 20, 
          marginBottom: 24,
          border: `2px solid ${colors.ai}30`,
        }}>
          <h4 style={{ margin: 0, marginBottom: 16, color: colors.ai }}>Создать A/B тест</h4>
          
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
              Название теста
            </label>
            <input
              type="text"
              value={testName}
              onChange={e => setTestName(e.target.value)}
              placeholder="напр.: Сравнение GPT-4o vs Claude"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 8,
                border: `1px solid ${colors.gray[300]}`,
                fontSize: 14,
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                Тип задачи
              </label>
              <select
                value={taskType}
                onChange={e => setTaskType(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: `1px solid ${colors.gray[300]}`,
                  fontSize: 14,
                  background: 'white',
                }}
              >
                <option value="all">Всё (теги + output + аннотация)</option>
                <option value="tags">Только теги</option>
                <option value="output">Только output</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                Количество семплов
              </label>
              <input
                type="number"
                value={sampleLimit}
                onChange={e => setSampleLimit(parseInt(e.target.value) || 20)}
                min={5}
                max={100}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: `1px solid ${colors.gray[300]}`,
                  fontSize: 14,
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          {/* Models */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <label style={{ fontSize: 12, fontWeight: 600 }}>Модели для сравнения</label>
              <button
                onClick={addModel}
                style={{
                  padding: '4px 12px',
                  borderRadius: 6,
                  border: `1px solid ${colors.gray[300]}`,
                  background: 'white',
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                + Добавить модель
              </button>
            </div>
            
            {models.map((model, idx) => (
              <div key={idx} style={{ 
                background: 'white', 
                border: `1px solid ${colors.gray[200]}`,
                borderRadius: 8,
                padding: 12,
                marginBottom: 8,
              }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 8, alignItems: 'end' }}>
                  <div>
                    <label style={{ fontSize: 10, color: colors.gray[500] }}>Название</label>
                    <input
                      type="text"
                      value={model.name}
                      onChange={e => updateModel(idx, 'name', e.target.value)}
                      style={{
                        width: '100%',
                        padding: '6px 8px',
                        borderRadius: 6,
                        border: `1px solid ${colors.gray[300]}`,
                        fontSize: 13,
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 10, color: colors.gray[500] }}>Провайдер</label>
                    <select
                      value={model.provider}
                      onChange={e => updateModel(idx, 'provider', e.target.value)}
                      style={{
                        width: '100%',
                        padding: '6px 8px',
                        borderRadius: 6,
                        border: `1px solid ${colors.gray[300]}`,
                        fontSize: 13,
                        background: 'white',
                      }}
                    >
                      <option value="openai">OpenAI</option>
                      <option value="anthropic">Anthropic</option>
                      <option value="ollama">Ollama</option>
                      <option value="mock">Mock</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 10, color: colors.gray[500] }}>Модель</label>
                    <input
                      type="text"
                      value={model.model}
                      onChange={e => updateModel(idx, 'model', e.target.value)}
                      placeholder="gpt-4o-mini"
                      style={{
                        width: '100%',
                        padding: '6px 8px',
                        borderRadius: 6,
                        border: `1px solid ${colors.gray[300]}`,
                        fontSize: 13,
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                  {models.length > 2 && (
                    <button
                      onClick={() => removeModel(idx)}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 6,
                        border: `1px solid ${colors.danger}`,
                        background: '#fee2e2',
                        color: colors.danger,
                        cursor: 'pointer',
                        fontSize: 12,
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>
                {(model.provider === 'openai' || model.provider === 'anthropic') && (
                  <div style={{ marginTop: 8 }}>
                    <label style={{ fontSize: 10, color: colors.gray[500] }}>API Key</label>
                    <input
                      type="password"
                      value={model.api_key}
                      onChange={e => updateModel(idx, 'api_key', e.target.value)}
                      placeholder="sk-..."
                      style={{
                        width: '100%',
                        padding: '6px 8px',
                        borderRadius: 6,
                        border: `1px solid ${colors.gray[300]}`,
                        fontSize: 13,
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Examples */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
              Примеры для обучения (few-shot)
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {samples.slice(0, 15).map(s => (
                <button
                  key={s.id}
                  onClick={() => setSelectedExamples(prev => 
                    prev.includes(s.id) ? prev.filter(id => id !== s.id) : [...prev, s.id]
                  )}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 12,
                    border: selectedExamples.includes(s.id) ? `2px solid ${colors.ai}` : `1px solid ${colors.gray[300]}`,
                    background: selectedExamples.includes(s.id) ? `${colors.ai}20` : 'white',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  #{s.metadata?.row_index ?? s.id}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={createTest}
            disabled={creating || !testName.trim()}
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: 8,
              border: 'none',
              background: creating ? colors.gray[400] : `linear-gradient(135deg, ${colors.ai} 0%, ${colors.primaryDark} 100%)`,
              color: 'white',
              fontWeight: 600,
              cursor: creating ? 'not-allowed' : 'pointer',
            }}
          >
            {creating ? '⏳ Запуск...' : '🚀 Запустить A/B тест'}
          </button>
        </div>
      )}

      {/* Tests List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: 40, color: colors.gray[400] }}>Загрузка...</div>
      ) : tests.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: colors.gray[400] }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>⚖️</div>
          A/B тестов пока нет
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {tests.map(test => (
            <div
              key={test.id}
              onClick={() => setSelectedTest(selectedTest?.id === test.id ? null : test)}
              style={{
                border: `1px solid ${colors.gray[200]}`,
                borderRadius: 10,
                padding: 16,
                cursor: 'pointer',
                background: selectedTest?.id === test.id ? colors.gray[50] : 'white',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>{test.name}</div>
                  <div style={{ fontSize: 12, color: colors.gray[500] }}>
                    Модели: {test.models.join(' vs ')}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <StatusBadge status={test.status} />
                  {test.winner && (
                    <div style={{ 
                      marginTop: 4,
                      fontSize: 12, 
                      color: colors.success,
                      fontWeight: 600,
                    }}>
                      🏆 {test.winner}
                    </div>
                  )}
                </div>
              </div>

              {/* Results */}
              {selectedTest?.id === test.id && test.results && (
                <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${colors.gray[200]}` }}>
                  <h5 style={{ margin: 0, marginBottom: 12, fontSize: 13 }}>Результаты:</h5>
                  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Object.keys(test.results).length}, 1fr)`, gap: 12 }}>
                    {Object.entries(test.results).map(([modelName, result]: [string, any]) => (
                      <div key={modelName} style={{
                        background: test.winner === modelName ? '#dcfce7' : colors.gray[50],
                        border: test.winner === modelName ? `2px solid ${colors.success}` : `1px solid ${colors.gray[200]}`,
                        borderRadius: 8,
                        padding: 12,
                      }}>
                        <div style={{ fontWeight: 600, marginBottom: 8, fontSize: 13 }}>
                          {test.winner === modelName && '🏆 '}{modelName}
                        </div>
                        <div style={{ fontSize: 12, color: colors.gray[600] }}>
                          <div>✓ Успешно: {result.successful}</div>
                          <div>✗ Ошибок: {result.failed}</div>
                          <div>⏱ Время: {result.total_time}с</div>
                          {result.metrics?.accuracy && (
                            <div style={{ marginTop: 4, fontWeight: 600, color: colors.primary }}>
                              Accuracy: {Math.round(result.metrics.accuracy * 100)}%
                            </div>
                          )}
                          {result.metrics?.exact_match && (
                            <div style={{ marginTop: 4, fontWeight: 600, color: colors.primary }}>
                              Exact match: {Math.round(result.metrics.exact_match * 100)}%
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { bg: string; text: string; label: string }> = {
    pending: { bg: colors.gray[100], text: colors.gray[600], label: '⏳ Ожидание' },
    running: { bg: '#dbeafe', text: '#1e40af', label: '🔄 Выполняется' },
    completed: { bg: '#dcfce7', text: '#166534', label: '✓ Завершён' },
    failed: { bg: '#fee2e2', text: '#991b1b', label: '✗ Ошибка' },
  }
  
  const c = config[status] || config.pending
  
  return (
    <span style={{
      background: c.bg,
      color: c.text,
      padding: '4px 10px',
      borderRadius: 12,
      fontSize: 11,
      fontWeight: 500,
    }}>
      {c.label}
    </span>
  )
}
