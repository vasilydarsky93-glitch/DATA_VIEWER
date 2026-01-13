import React, { useEffect, useState, useRef } from 'react'

// Components
import MetricsPanel from './components/MetricsPanel'
import ABTestPanel from './components/ABTestPanel'
import VersionsPanel from './components/VersionsPanel'
import DashboardPanel from './components/DashboardPanel'
import AuthPanel from './components/AuthPanel'

// Types
type Dataset = { 
  id: string
  name: string
  task_type: string
  created_at: string 
}

type Sample = {
  id: string
  dataset_id: string
  input: { raw: string }
  output: any
  ground_truth: any
  metadata: { tags?: string[], annotation?: string, row_index?: number, source_file?: string }
  created_at: string
}

type DatasetStats = {
  dataset_id: string
  name: string
  task_type: string
  total_samples: number
  with_output: number
  without_output: number
  with_ground_truth: number
  completion_rate: number
  tags: Record<string, number>
}

type LLMProvider = 'mock' | 'openai' | 'anthropic' | 'ollama' | 'local'
type TaskType = 'tags' | 'output' | 'annotation' | 'all'

type LLMConfig = {
  provider: LLMProvider
  model: string
  api_key: string
  base_url: string
  temperature: number
}

type ProcessingResult = {
  sample_id: string
  success: boolean
  tags?: string[]
  output?: string
  annotation?: string
  error?: string
  applied: boolean
}

const API = import.meta.env.VITE_API_URL || ''

// Color palette
const colors = {
  primary: '#667eea',
  primaryDark: '#764ba2',
  success: '#059669',
  danger: '#dc2626',
  warning: '#d97706',
  ai: '#8b5cf6',
  aiDark: '#6d28d9',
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

// Tag colors
const tagColors = [
  { bg: '#dbeafe', text: '#1e40af' },
  { bg: '#dcfce7', text: '#166534' },
  { bg: '#fef3c7', text: '#92400e' },
  { bg: '#fce7f3', text: '#9d174d' },
  { bg: '#e0e7ff', text: '#3730a3' },
  { bg: '#ccfbf1', text: '#115e59' },
]

function getTagColor(tag: string) {
  const index = tag.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) % tagColors.length
  return tagColors[index]
}

type User = {
  id: string
  email: string
  username: string
  full_name?: string
  role: string
  is_active: boolean
}

export default function App() {
  // Auth state
  const [user, setUser] = useState<User | null>(null)
  const [authToken, setAuthToken] = useState<string | null>(localStorage.getItem('auth_token'))
  
  // State
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [selectedDataset, setSelectedDataset] = useState<Dataset | null>(null)
  const [samples, setSamples] = useState<Sample[]>([])
  const [stats, setStats] = useState<DatasetStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  
  // Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [filterOutput, setFilterOutput] = useState<'all' | 'with' | 'without'>('all')
  const [filterTag, setFilterTag] = useState<string>('')
  
  // Edit mode
  const [editingSample, setEditingSample] = useState<Sample | null>(null)
  const [editOutput, setEditOutput] = useState('')
  const [editAnnotation, setEditAnnotation] = useState('')
  const [newTag, setNewTag] = useState('')
  
  // View mode
  const [viewMode, setViewMode] = useState<'list' | 'stats' | 'llm' | 'metrics' | 'ab-test' | 'versions'>('list')
  const [showDashboard, setShowDashboard] = useState(false)
  
  // LLM Agent State
  const [llmConfig, setLlmConfig] = useState<LLMConfig>({
    provider: 'openai',
    model: 'gpt-4o-mini',
    api_key: '',
    base_url: '',
    temperature: 0.3,
  })
  const [llmTaskType, setLlmTaskType] = useState<TaskType>('all')
  const [llmCustomPrompt, setLlmCustomPrompt] = useState('')
  const [llmAvailableTags, setLlmAvailableTags] = useState('')
  const [llmExampleIds, setLlmExampleIds] = useState<string[]>([])
  const [llmProcessing, setLlmProcessing] = useState(false)
  const [llmProgress, setLlmProgress] = useState<{ current: number; total: number } | null>(null)
  const [llmResults, setLlmResults] = useState<ProcessingResult[]>([])
  const [llmLimit, setLlmLimit] = useState(10)
  const [llmApplyResults, setLlmApplyResults] = useState(false)
  
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Check auth on mount
  useEffect(() => {
    if (authToken) {
      fetch(`${API}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${authToken}` },
      })
        .then(r => r.ok ? r.json() : Promise.reject())
        .then(setUser)
        .catch(() => {
          localStorage.removeItem('auth_token')
          setAuthToken(null)
        })
    }
  }, [authToken])

  const handleLogin = (userData: User, token: string) => {
    setUser(userData)
    setAuthToken(token)
  }

  const handleLogout = () => {
    setUser(null)
    setAuthToken(null)
  }

  // Fetch datasets
  const fetchDatasets = () => {
    setLoading(true)
    fetch(`${API}/api/v1/datasets`)
      .then(r => r.ok ? r.json() : Promise.reject(`HTTP ${r.status}`))
      .then(d => { setDatasets(d.items ?? []); setError(null) })
      .catch(e => setError(String(e)))
      .finally(() => setLoading(false))
  }

  useEffect(() => { fetchDatasets() }, [])

  // Fetch samples with filters
  const fetchSamples = (dataset: Dataset) => {
    setSelectedDataset(dataset)
    setSamples([])
    setStats(null)
    setLlmExampleIds([])
    setLlmResults([])
    
    const params = new URLSearchParams({ limit: '200' })
    if (searchQuery) params.append('search', searchQuery)
    if (filterOutput === 'with') params.append('has_output', 'true')
    if (filterOutput === 'without') params.append('has_output', 'false')
    if (filterTag) params.append('tag', filterTag)
    
    fetch(`${API}/api/v1/datasets/${dataset.id}/samples?${params}`)
      .then(r => r.json())
      .then(d => setSamples(d.items ?? []))
      .catch(e => setError(String(e)))
    
    // Also fetch stats
    fetch(`${API}/api/v1/datasets/${dataset.id}/stats`)
      .then(r => r.json())
      .then(d => setStats(d))
      .catch(() => {})
  }

  // Refetch when filters change
  useEffect(() => {
    if (selectedDataset) {
      const timer = setTimeout(() => fetchSamples(selectedDataset), 300)
      return () => clearTimeout(timer)
    }
  }, [searchQuery, filterOutput, filterTag])

  // Import dataset
  const handleImport = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const formData = new FormData(form)
    
    if (!formData.get('file') || !(formData.get('file') as File).size) {
      setError('Please select a file')
      return
    }

    setUploading(true)
    setError(null)
    
    try {
      const response = await fetch(`${API}/api/v1/datasets/import`, {
        method: 'POST',
        body: formData,
      })
      
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.detail || `HTTP ${response.status}`)
      }
      
      const result = await response.json()
      showSuccess(`Dataset "${result.name}" imported!`)
      form.reset()
      fetchDatasets()
    } catch (e) {
      setError(String(e))
    } finally {
      setUploading(false)
    }
  }

  // Delete dataset
  const handleDelete = async (dataset: Dataset) => {
    if (!confirm(`Delete "${dataset.name}"? This will remove all samples.`)) return
    
    try {
      await fetch(`${API}/api/v1/datasets/${dataset.id}`, { method: 'DELETE' })
      showSuccess(`Dataset "${dataset.name}" deleted`)
      if (selectedDataset?.id === dataset.id) {
        setSelectedDataset(null)
        setSamples([])
        setStats(null)
      }
      fetchDatasets()
    } catch (e) {
      setError(String(e))
    }
  }

  // Export dataset
  const handleExport = (dataset: Dataset) => {
    window.open(`${API}/api/v1/datasets/${dataset.id}/export`, '_blank')
  }

  // Update sample
  const handleSaveSample = async () => {
    if (!editingSample) return
    
    try {
      const body: any = {}
      if (editOutput.trim()) {
        body.output = { prediction: editOutput.trim() }
      }
      if (editAnnotation.trim()) {
        body.annotation = editAnnotation.trim()
      }
      
      const response = await fetch(`${API}/api/v1/samples/${editingSample.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      
      if (!response.ok) throw new Error('Failed to save')
      
      const updated = await response.json()
      setSamples(prev => prev.map(s => s.id === updated.id ? updated : s))
      setEditingSample(null)
      showSuccess('Sample saved!')
      
      // Refresh stats
      if (selectedDataset) {
        fetch(`${API}/api/v1/datasets/${selectedDataset.id}/stats`)
          .then(r => r.json())
          .then(d => setStats(d))
      }
    } catch (e) {
      setError(String(e))
    }
  }

  // Add tag to sample
  const handleAddTag = async (sample: Sample, tag: string) => {
    if (!tag.trim()) return
    
    try {
      const response = await fetch(`${API}/api/v1/samples/${sample.id}/tags`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tags: [tag.trim()] }),
      })
      
      if (!response.ok) throw new Error('Failed to add tag')
      
      const updated = await response.json()
      setSamples(prev => prev.map(s => s.id === updated.id ? updated : s))
      setNewTag('')
    } catch (e) {
      setError(String(e))
    }
  }

  // Remove tag from sample
  const handleRemoveTag = async (sample: Sample, tag: string) => {
    try {
      const response = await fetch(`${API}/api/v1/samples/${sample.id}/tags/${encodeURIComponent(tag)}`, {
        method: 'DELETE',
      })
      
      if (!response.ok) throw new Error('Failed to remove tag')
      
      const updated = await response.json()
      setSamples(prev => prev.map(s => s.id === updated.id ? updated : s))
    } catch (e) {
      setError(String(e))
    }
  }

  // Toggle sample as LLM example
  const toggleLlmExample = (sampleId: string) => {
    setLlmExampleIds(prev => 
      prev.includes(sampleId) 
        ? prev.filter(id => id !== sampleId)
        : [...prev, sampleId]
    )
  }

  // Run LLM Agent on dataset
  const runLlmAgent = async () => {
    if (!selectedDataset) return
    
    setLlmProcessing(true)
    setLlmResults([])
    setError(null)
    
    try {
      const body = {
        dataset_id: selectedDataset.id,
        task: {
          task_type: llmTaskType,
          available_tags: llmAvailableTags.split(',').map(t => t.trim()).filter(Boolean),
          custom_prompt: llmCustomPrompt || null,
        },
        example_sample_ids: llmExampleIds,
        config: {
          provider: llmConfig.provider,
          model: llmConfig.model,
          api_key: llmConfig.api_key || null,
          base_url: llmConfig.base_url || null,
          temperature: llmConfig.temperature,
        },
        apply_results: llmApplyResults,
        limit: llmLimit,
      }
      
      const response = await fetch(`${API}/api/v1/llm-agent/process-dataset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.detail || `HTTP ${response.status}`)
      }
      
      const result = await response.json()
      setLlmResults(result.results)
      setLlmProgress({ current: result.processed, total: result.total_samples })
      
      if (llmApplyResults && selectedDataset) {
        // Refresh samples to show applied changes
        fetchSamples(selectedDataset)
      }
      
      showSuccess(`Processed ${result.successful} of ${result.processed} samples!`)
      
    } catch (e) {
      setError(String(e))
    } finally {
      setLlmProcessing(false)
    }
  }

  // Apply single LLM result to sample
  const applyLlmResult = async (result: ProcessingResult) => {
    try {
      const body: any = {}
      if (result.output) {
        body.output = { llm_generated: result.output }
      }
      if (result.annotation) {
        body.annotation = result.annotation
      }
      
      const response = await fetch(`${API}/api/v1/samples/${result.sample_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      
      if (!response.ok) throw new Error('Failed to apply')
      
      // Add tags if any
      if (result.tags && result.tags.length > 0) {
        await fetch(`${API}/api/v1/samples/${result.sample_id}/tags`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tags: result.tags }),
        })
      }
      
      // Update results to show applied
      setLlmResults(prev => prev.map(r => 
        r.sample_id === result.sample_id ? { ...r, applied: true } : r
      ))
      
      // Refresh samples
      if (selectedDataset) {
        fetchSamples(selectedDataset)
      }
      
      showSuccess('Result applied!')
    } catch (e) {
      setError(String(e))
    }
  }

  // Apply all LLM results
  const applyAllLlmResults = async () => {
    const successResults = llmResults.filter(r => r.success && !r.applied)
    if (successResults.length === 0) return
    
    setLlmProcessing(true)
    let applied = 0
    
    for (const result of successResults) {
      try {
        const body: any = {}
        if (result.output) {
          body.output = { llm_generated: result.output }
        }
        if (result.annotation) {
          body.annotation = result.annotation
        }
        
        await fetch(`${API}/api/v1/samples/${result.sample_id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        
        if (result.tags && result.tags.length > 0) {
          await fetch(`${API}/api/v1/samples/${result.sample_id}/tags`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tags: result.tags }),
          })
        }
        
        setLlmResults(prev => prev.map(r => 
          r.sample_id === result.sample_id ? { ...r, applied: true } : r
        ))
        applied++
      } catch (e) {
        console.error(`Failed to apply result for ${result.sample_id}:`, e)
      }
    }
    
    setLlmProcessing(false)
    if (selectedDataset) {
      fetchSamples(selectedDataset)
    }
    showSuccess(`Applied ${applied} results!`)
  }

  // Show success message
  const showSuccess = (msg: string) => {
    setSuccessMessage(msg)
    setTimeout(() => setSuccessMessage(null), 3000)
  }

  // Start editing sample
  const startEdit = (sample: Sample) => {
    setEditingSample(sample)
    setEditOutput(sample.output?.prediction || sample.output?.text || sample.output?.llm_generated || '')
    setEditAnnotation(sample.metadata?.annotation || '')
  }

  return (
    <div style={{ 
      fontFamily: "'Inter', system-ui, -apple-system, sans-serif", 
      minHeight: '100vh',
      background: `linear-gradient(135deg, ${colors.primary} 0%, ${colors.primaryDark} 100%)`,
      padding: 24,
    }}>
      <div style={{ maxWidth: 1400, margin: '0 auto' }}>
        {/* Header */}
        <header style={{
          background: 'white',
          borderRadius: 16,
          padding: '24px 32px',
          marginBottom: 24,
          boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
          <div>
            <h1 style={{ 
              margin: 0, 
              fontSize: 28,
              background: `linear-gradient(135deg, ${colors.primary} 0%, ${colors.primaryDark} 100%)`,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}>
              🤖 AI Data Viewer
            </h1>
            <p style={{ margin: 0, marginTop: 4, color: colors.gray[500], fontSize: 14 }}>
              Платформа для управления датасетами с автоматизацией на базе LLM
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              onClick={() => setShowDashboard(!showDashboard)}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: showDashboard ? `2px solid ${colors.primary}` : `1px solid ${colors.gray[200]}`,
                background: showDashboard ? `${colors.primary}10` : 'white',
                color: showDashboard ? colors.primary : colors.gray[600],
                cursor: 'pointer',
                fontSize: 14,
                fontWeight: showDashboard ? 600 : 400,
              }}
            >
              📈 Дашборд
            </button>
            <a 
              href={`${API || 'http://localhost:8000'}/docs`}
              target="_blank"
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: `1px solid ${colors.gray[200]}`,
                background: 'white',
                color: colors.gray[600],
                textDecoration: 'none',
                fontSize: 14,
              }}
            >
              📚 API
            </a>
            <div style={{ marginLeft: 8 }}>
              <AuthPanel user={user} onLogin={handleLogin} onLogout={handleLogout} />
            </div>
          </div>
        </header>

        {/* Messages */}
        {error && (
          <div style={{ 
            background: '#fee2e2', 
            border: '1px solid #fecaca',
            borderRadius: 12, 
            padding: 16, 
            marginBottom: 24,
            color: '#991b1b',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}>
            <span><strong>Error:</strong> {error}</span>
            <button onClick={() => setError(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20 }}>×</button>
          </div>
        )}

        {successMessage && (
          <div style={{ 
            background: '#d1fae5', 
            border: '1px solid #a7f3d0',
            borderRadius: 12, 
            padding: 16, 
            marginBottom: 24,
            color: '#065f46',
          }}>
            ✓ {successMessage}
          </div>
        )}

        {/* Dashboard View */}
        {showDashboard && (
          <div style={{
            background: 'white',
            borderRadius: 16,
            boxShadow: '0 10px 40px rgba(0,0,0,0.1)',
            marginBottom: 24,
            minHeight: 600,
          }}>
            <DashboardPanel />
          </div>
        )}

        {/* Main Layout */}
        {!showDashboard && (
        <div style={{ display: 'grid', gridTemplateColumns: selectedDataset ? '400px 1fr' : '1fr', gap: 24 }}>
          {/* Left Column - Datasets */}
          <div style={{
            background: 'white',
            borderRadius: 16,
            padding: 24,
            boxShadow: '0 10px 40px rgba(0,0,0,0.1)',
            maxHeight: 'calc(100vh - 180px)',
            overflow: 'auto',
          }}>
            {/* Import Form */}
            <div style={{ 
              background: colors.gray[50], 
              borderRadius: 12, 
              padding: 20, 
              marginBottom: 24,
              border: `2px dashed ${colors.gray[200]}`,
            }}>
              <h3 style={{ margin: 0, marginBottom: 16, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>📤</span> Импорт датасета
              </h3>
              <form onSubmit={handleImport}>
                <input
                  type="text"
                  name="name"
                  placeholder="Название датасета"
                  required
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: `1px solid ${colors.gray[300]}`,
                    fontSize: 14,
                    boxSizing: 'border-box',
                    marginBottom: 10,
                  }}
                />
                <select 
                  name="task_type" 
                  required
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: `1px solid ${colors.gray[300]}`,
                    fontSize: 14,
                    background: 'white',
                    marginBottom: 10,
                  }}
                >
                  <option value="classification">Классификация</option>
                  <option value="semantic">Семантика</option>
                  <option value="generative">Генеративный</option>
                  <option value="rag">RAG</option>
                  <option value="agent">Агент</option>
                </select>
                <input
                  ref={fileInputRef}
                  type="file"
                  name="file"
                  accept=".csv,.xlsx,.xls"
                  required
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: `1px solid ${colors.gray[300]}`,
                    fontSize: 14,
                    boxSizing: 'border-box',
                    marginBottom: 10,
                  }}
                />
                <button 
                  type="submit"
                  disabled={uploading}
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: 8,
                    border: 'none',
                    background: uploading ? colors.gray[400] : `linear-gradient(135deg, ${colors.primary} 0%, ${colors.primaryDark} 100%)`,
                    color: 'white',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: uploading ? 'not-allowed' : 'pointer',
                  }}
                >
                  {uploading ? '⏳ Загрузка...' : '📥 Импортировать'}
                </button>
              </form>
            </div>

            {/* Dataset List Header */}
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              marginBottom: 16,
            }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>📊 Датасеты</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ 
                  background: colors.gray[100], 
                  padding: '4px 10px', 
                  borderRadius: 16,
                  fontSize: 13,
                  color: colors.gray[600],
                }}>
                  {datasets.length} всего
                </span>
                <button
                  onClick={fetchDatasets}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: `1px solid ${colors.gray[300]}`,
                    background: 'white',
                    cursor: 'pointer',
                    fontSize: 13,
                  }}
                >
                  🔄
                </button>
              </div>
            </div>

            {/* Dataset List */}
            {loading ? (
              <div style={{ textAlign: 'center', padding: 40, color: colors.gray[400] }}>Загрузка...</div>
            ) : datasets.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 40, color: colors.gray[400] }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>📊</div>
                Датасетов пока нет
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {datasets.map(ds => (
                  <div 
                    key={ds.id} 
                    style={{ 
                      border: selectedDataset?.id === ds.id ? `2px solid ${colors.primary}` : `1px solid ${colors.gray[200]}`, 
                      borderRadius: 10, 
                      padding: 14,
                      cursor: 'pointer',
                      background: selectedDataset?.id === ds.id ? '#f5f3ff' : 'white',
                      transition: 'all 0.15s',
                    }}
                    onClick={() => fetchSamples(ds)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4, color: colors.gray[700] }}>
                          {ds.name}
                        </div>
                        <span style={{ 
                          display: 'inline-block',
                          background: colors.gray[100], 
                          padding: '2px 8px', 
                          borderRadius: 4,
                          fontSize: 11,
                          color: colors.gray[500],
                        }}>
                          {ds.task_type}
                        </span>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 11, color: colors.gray[400], marginBottom: 6 }}>
                          {new Date(ds.created_at).toLocaleDateString()}
                        </div>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button
                            onClick={(e) => { e.stopPropagation(); handleExport(ds) }}
                            title="Export CSV"
                            style={{
                              padding: '4px 8px',
                              borderRadius: 4,
                              border: `1px solid ${colors.gray[200]}`,
                              background: 'white',
                              cursor: 'pointer',
                              fontSize: 12,
                            }}
                          >
                            📥
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); handleDelete(ds) }}
                            title="Delete"
                            style={{
                              padding: '4px 8px',
                              borderRadius: 4,
                              border: '1px solid #fecaca',
                              background: '#fee2e2',
                              color: colors.danger,
                              cursor: 'pointer',
                              fontSize: 12,
                            }}
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Column - Samples & Stats & LLM */}
          {selectedDataset && (
            <div style={{
              background: 'white',
              borderRadius: 16,
              boxShadow: '0 10px 40px rgba(0,0,0,0.1)',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: 'calc(100vh - 180px)',
            }}>
              {/* Header */}
              <div style={{ 
                padding: '20px 24px',
                borderBottom: `1px solid ${colors.gray[200]}`,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 20, color: colors.gray[700] }}>
                    📋 {selectedDataset.name}
                  </h2>
                  {stats && (
                    <p style={{ margin: 0, marginTop: 4, fontSize: 13, color: colors.gray[500] }}>
                      {stats.total_samples} семплов • {stats.completion_rate}% завершено
                    </p>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <TabButton active={viewMode === 'list'} onClick={() => setViewMode('list')}>
                    📋 Список
                  </TabButton>
                  <TabButton active={viewMode === 'stats'} onClick={() => setViewMode('stats')}>
                    📊 Обзор
                  </TabButton>
                  <TabButton active={viewMode === 'metrics'} onClick={() => setViewMode('metrics')}>
                    🎯 Метрики
                  </TabButton>
                  <TabButton active={viewMode === 'llm'} onClick={() => setViewMode('llm')} ai>
                    🧠 ИИ-агент
                  </TabButton>
                  <TabButton active={viewMode === 'ab-test'} onClick={() => setViewMode('ab-test')} ai>
                    ⚖️ A/B тест
                  </TabButton>
                  <TabButton active={viewMode === 'versions'} onClick={() => setViewMode('versions')}>
                    📜 Версии
                  </TabButton>
                  <button
                    onClick={() => handleExport(selectedDataset)}
                    title="Экспорт в CSV"
                    style={{
                      padding: '8px 12px',
                      borderRadius: 6,
                      border: `1px solid ${colors.gray[300]}`,
                      background: 'white',
                      color: colors.gray[600],
                      cursor: 'pointer',
                      fontSize: 12,
                    }}
                  >
                    📥
                  </button>
                  <button
                    onClick={() => { setSelectedDataset(null); setSamples([]); setStats(null) }}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 6,
                      border: `1px solid ${colors.gray[300]}`,
                      background: 'white',
                      color: colors.gray[600],
                      cursor: 'pointer',
                      fontSize: 12,
                    }}
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* LLM Agent View */}
              {viewMode === 'llm' && (
                <div style={{ padding: 24, overflow: 'auto' }}>
                  <div style={{ 
                    background: `linear-gradient(135deg, ${colors.ai}15 0%, ${colors.aiDark}15 100%)`,
                    borderRadius: 12,
                    padding: 20,
                    marginBottom: 24,
                    border: `1px solid ${colors.ai}30`,
                  }}>
                    <h3 style={{ margin: 0, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8, color: colors.aiDark }}>
                      <span style={{ fontSize: 24 }}>🧠</span>
                      Настройка ИИ-агента
                    </h3>
                    
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                      {/* Provider */}
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: colors.gray[600] }}>
                          Провайдер
                        </label>
                        <select
                          value={llmConfig.provider}
                          onChange={e => setLlmConfig({ ...llmConfig, provider: e.target.value as LLMProvider })}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: 8,
                            border: `1px solid ${colors.gray[300]}`,
                            fontSize: 14,
                            background: 'white',
                          }}
                        >
                          <option value="openai">🟢 OpenAI</option>
                          <option value="anthropic">🟠 Anthropic</option>
                          <option value="ollama">🦙 Ollama (локальный)</option>
                          <option value="local">🖥️ Локальная LLM (vLLM/TGI)</option>
                          <option value="mock">🎭 Демо-режим</option>
                        </select>
                      </div>
                      
                      {/* Model */}
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: colors.gray[600] }}>
                          Модель
                        </label>
                        {(llmConfig.provider === 'ollama' || llmConfig.provider === 'local') ? (
                          <input
                            type="text"
                            value={llmConfig.model}
                            onChange={e => setLlmConfig({ ...llmConfig, model: e.target.value })}
                            placeholder="напр.: qwen3:32b, llama3.3:70b"
                            style={{
                              width: '100%',
                              padding: '10px 12px',
                              borderRadius: 8,
                              border: `1px solid ${colors.gray[300]}`,
                              fontSize: 14,
                              boxSizing: 'border-box',
                            }}
                          />
                        ) : (
                          <select
                            value={llmConfig.model}
                            onChange={e => setLlmConfig({ ...llmConfig, model: e.target.value })}
                            style={{
                              width: '100%',
                              padding: '10px 12px',
                              borderRadius: 8,
                              border: `1px solid ${colors.gray[300]}`,
                              fontSize: 14,
                              background: 'white',
                            }}
                          >
                            {llmConfig.provider === 'openai' && (
                              <>
                                <option value="gpt-4o-mini">GPT-4o Mini (быстрый и дешёвый)</option>
                                <option value="gpt-4o">GPT-4o (лучшее качество)</option>
                                <option value="gpt-4-turbo">GPT-4 Turbo (мощный)</option>
                                <option value="gpt-3.5-turbo">GPT-3.5 Turbo (экономичный)</option>
                              </>
                            )}
                            {llmConfig.provider === 'anthropic' && (
                              <>
                                <option value="claude-sonnet-4-20250514">Claude Sonnet 4 (новейший)</option>
                                <option value="claude-3-5-sonnet-20241022">Claude 3.5 Sonnet</option>
                                <option value="claude-3-opus-20240229">Claude 3 Opus (мощный)</option>
                                <option value="claude-3-haiku-20240307">Claude 3 Haiku (быстрый)</option>
                              </>
                            )}
                            {llmConfig.provider === 'mock' && (
                              <option value="mock">Демо-модель</option>
                            )}
                          </select>
                        )}
                      </div>
                    </div>
                    
                    {/* API Key */}
                    {(llmConfig.provider === 'openai' || llmConfig.provider === 'anthropic') && (
                      <div style={{ marginBottom: 16 }}>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: colors.gray[600] }}>
                          API-ключ
                        </label>
                        <input
                          type="password"
                          value={llmConfig.api_key}
                          onChange={e => setLlmConfig({ ...llmConfig, api_key: e.target.value })}
                          placeholder={`Введите ${llmConfig.provider === 'openai' ? 'OpenAI' : 'Anthropic'} API-ключ...`}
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
                    )}
                    
                    {/* Base URL for local LLMs */}
                    {(llmConfig.provider === 'ollama' || llmConfig.provider === 'local') && (
                      <div style={{ marginBottom: 16 }}>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: colors.gray[600] }}>
                          Адрес сервера (Base URL)
                        </label>
                        <input
                          type="text"
                          value={llmConfig.base_url}
                          onChange={e => setLlmConfig({ ...llmConfig, base_url: e.target.value })}
                          placeholder={llmConfig.provider === 'ollama' ? 'http://localhost:11434' : 'http://localhost:8080'}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: 8,
                            border: `1px solid ${colors.gray[300]}`,
                            fontSize: 14,
                            boxSizing: 'border-box',
                          }}
                        />
                        <div style={{ fontSize: 11, color: colors.gray[400], marginTop: 4 }}>
                          {llmConfig.provider === 'ollama' 
                            ? '💡 По умолчанию: http://localhost:11434 (стандартный порт Ollama)'
                            : '💡 OpenAI-совместимый эндпоинт (vLLM, llama.cpp server, TGI)'}
                        </div>
                      </div>
                    )}
                    
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                      {/* Task Type */}
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: colors.gray[600] }}>
                          Тип задачи
                        </label>
                        <select
                          value={llmTaskType}
                          onChange={e => setLlmTaskType(e.target.value as TaskType)}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: 8,
                            border: `1px solid ${colors.gray[300]}`,
                            fontSize: 14,
                            background: 'white',
                          }}
                        >
                          <option value="all">🎯 Всё (Теги + Output + Аннотация)</option>
                          <option value="tags">🏷️ Только теги</option>
                          <option value="output">💬 Только output</option>
                          <option value="annotation">📝 Только аннотация</option>
                        </select>
                      </div>
                      
                      {/* Temperature */}
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: colors.gray[600] }}>
                          Температура: {llmConfig.temperature}
                        </label>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.1"
                          value={llmConfig.temperature}
                          onChange={e => setLlmConfig({ ...llmConfig, temperature: parseFloat(e.target.value) })}
                          style={{ width: '100%' }}
                        />
                        <div style={{ fontSize: 10, color: colors.gray[400], display: 'flex', justifyContent: 'space-between' }}>
                          <span>точнее</span>
                          <span>креативнее</span>
                        </div>
                      </div>
                    </div>
                    
                    {/* Available Tags */}
                    {(llmTaskType === 'tags' || llmTaskType === 'all') && (
                      <div style={{ marginBottom: 16 }}>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: colors.gray[600] }}>
                          Доступные теги (через запятую)
                        </label>
                        <input
                          type="text"
                          value={llmAvailableTags}
                          onChange={e => setLlmAvailableTags(e.target.value)}
                          placeholder="напр.: положительный, отрицательный, нейтральный, требует проверки"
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
                    )}
                    
                    {/* Custom Prompt */}
                    <div style={{ marginBottom: 16 }}>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: colors.gray[600] }}>
                        Дополнительные инструкции (опционально)
                      </label>
                      <textarea
                        value={llmCustomPrompt}
                        onChange={e => setLlmCustomPrompt(e.target.value)}
                        placeholder="Добавьте специфические инструкции для ИИ-агента..."
                        style={{
                          width: '100%',
                          minHeight: 60,
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: `1px solid ${colors.gray[300]}`,
                          fontSize: 14,
                          resize: 'vertical',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                    
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                      {/* Limit */}
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: colors.gray[600] }}>
                          Количество семплов для обработки
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="100"
                          value={llmLimit}
                          onChange={e => setLlmLimit(parseInt(e.target.value) || 10)}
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
                      
                      {/* Auto Apply */}
                      <div style={{ display: 'flex', alignItems: 'center', paddingTop: 20 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={llmApplyResults}
                            onChange={e => setLlmApplyResults(e.target.checked)}
                            style={{ width: 18, height: 18 }}
                          />
                          <span style={{ fontSize: 14, color: colors.gray[600] }}>Автоматически применять результаты</span>
                        </label>
                      </div>
                    </div>
                  </div>
                  
                  {/* Few-Shot Examples */}
                  <div style={{ 
                    background: colors.gray[50],
                    borderRadius: 12,
                    padding: 20,
                    marginBottom: 24,
                  }}>
                    <h4 style={{ margin: 0, marginBottom: 12, fontSize: 14, color: colors.gray[700] }}>
                      📚 Примеры для обучения ({llmExampleIds.length} выбрано)
                    </h4>
                    <p style={{ margin: 0, marginBottom: 16, fontSize: 13, color: colors.gray[500] }}>
                      Выберите семплы ниже в качестве примеров для ИИ (few-shot learning).
                      Лучше всего работают примеры с заполненным output, ground truth или тегами.
                    </p>
                    
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {samples.slice(0, 20).map(sample => (
                        <button
                          key={sample.id}
                          onClick={() => toggleLlmExample(sample.id)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 16,
                            border: llmExampleIds.includes(sample.id) 
                              ? `2px solid ${colors.ai}` 
                              : `1px solid ${colors.gray[300]}`,
                            background: llmExampleIds.includes(sample.id) ? `${colors.ai}20` : 'white',
                            color: llmExampleIds.includes(sample.id) ? colors.aiDark : colors.gray[600],
                            cursor: 'pointer',
                            fontSize: 12,
                            fontWeight: llmExampleIds.includes(sample.id) ? 600 : 400,
                          }}
                        >
                          #{sample.metadata?.row_index ?? sample.id}
                          {sample.output && ' ✓'}
                          {sample.metadata?.tags?.length ? ` 🏷️${sample.metadata.tags.length}` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                  
                  {/* Run Button */}
                  <button
                    onClick={runLlmAgent}
                    disabled={llmProcessing}
                    style={{
                      width: '100%',
                      padding: '16px',
                      borderRadius: 12,
                      border: 'none',
                      background: llmProcessing 
                        ? colors.gray[400] 
                        : `linear-gradient(135deg, ${colors.ai} 0%, ${colors.aiDark} 100%)`,
                      color: 'white',
                      fontSize: 16,
                      fontWeight: 700,
                      cursor: llmProcessing ? 'not-allowed' : 'pointer',
                      marginBottom: 24,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    {llmProcessing ? (
                      <>⏳ Обработка...</>
                    ) : (
                      <>🚀 Запустить ИИ-агент</>
                    )}
                  </button>
                  
                  {/* Results */}
                  {llmResults.length > 0 && (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                        <h4 style={{ margin: 0, fontSize: 14, color: colors.gray[700] }}>
                          🎯 Результаты ({llmResults.filter(r => r.success).length}/{llmResults.length} успешно)
                        </h4>
                        {llmResults.filter(r => r.success && !r.applied).length > 0 && (
                          <button
                            onClick={applyAllLlmResults}
                            disabled={llmProcessing}
                            style={{
                              padding: '8px 16px',
                              borderRadius: 8,
                              border: 'none',
                              background: colors.success,
                              color: 'white',
                              fontWeight: 600,
                              cursor: llmProcessing ? 'not-allowed' : 'pointer',
                              opacity: llmProcessing ? 0.6 : 1,
                            }}
                          >
                            ✓ Применить все ({llmResults.filter(r => r.success && !r.applied).length})
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 400, overflow: 'auto' }}>
                        {llmResults.map(result => (
                          <div
                            key={result.sample_id}
                            style={{
                              border: `1px solid ${result.success ? colors.success : colors.danger}30`,
                              borderRadius: 10,
                              padding: 16,
                              background: result.success ? `${colors.success}05` : `${colors.danger}05`,
                            }}
                          >
                            <div style={{ 
                              display: 'flex', 
                              justifyContent: 'space-between', 
                              alignItems: 'start',
                              marginBottom: 12,
                            }}>
                              <div style={{ fontSize: 13, fontWeight: 600, color: colors.gray[700] }}>
                                Семпл #{result.sample_id}
                                {result.success ? (
                                  <span style={{ color: colors.success, marginLeft: 8 }}>✓ Успешно</span>
                                ) : (
                                  <span style={{ color: colors.danger, marginLeft: 8 }}>✗ Ошибка</span>
                                )}
                                {result.applied && (
                                  <span style={{ 
                                    background: colors.success, 
                                    color: 'white', 
                                    padding: '2px 8px', 
                                    borderRadius: 8, 
                                    fontSize: 11,
                                    marginLeft: 8,
                                  }}>
                                    Применено
                                  </span>
                                )}
                              </div>
                              {result.success && !result.applied && (
                                <button
                                  onClick={() => applyLlmResult(result)}
                                  style={{
                                    padding: '6px 12px',
                                    borderRadius: 6,
                                    border: 'none',
                                    background: colors.success,
                                    color: 'white',
                                    cursor: 'pointer',
                                    fontSize: 12,
                                    fontWeight: 600,
                                  }}
                                >
                                  ✓ Применить
                                </button>
                              )}
                            </div>
                            
                            {result.error && (
                              <div style={{ color: colors.danger, fontSize: 13, marginBottom: 8 }}>
                                Ошибка: {result.error}
                              </div>
                            )}
                            
                            {result.tags && result.tags.length > 0 && (
                              <div style={{ marginBottom: 8 }}>
                                <span style={{ fontSize: 12, color: colors.gray[500] }}>Теги: </span>
                                {result.tags.map(tag => {
                                  const color = getTagColor(tag)
                                  return (
                                    <span key={tag} style={{
                                      background: color.bg,
                                      color: color.text,
                                      padding: '2px 8px',
                                      borderRadius: 8,
                                      fontSize: 12,
                                      marginLeft: 4,
                                    }}>
                                      {tag}
                                    </span>
                                  )
                                })}
                              </div>
                            )}
                            
                            {result.output && (
                              <div style={{ marginBottom: 8 }}>
                                <span style={{ fontSize: 12, color: colors.gray[500] }}>Output: </span>
                                <span style={{ fontSize: 13, color: colors.gray[700] }}>{result.output}</span>
                              </div>
                            )}
                            
                            {result.annotation && (
                              <div>
                                <span style={{ fontSize: 12, color: colors.gray[500] }}>Аннотация: </span>
                                <span style={{ fontSize: 13, color: colors.gray[700], fontStyle: 'italic' }}>{result.annotation}</span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Stats View */}
              {viewMode === 'stats' && stats && (
                <div style={{ padding: 24, overflow: 'auto' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
                    <StatCard title="Всего семплов" value={stats.total_samples} color={colors.primary} />
                    <StatCard title="С output" value={stats.with_output} color={colors.success} />
                    <StatCard title="Без output" value={stats.without_output} color={colors.warning} />
                    <StatCard title="Готовность" value={`${stats.completion_rate}%`} color={colors.primaryDark} />
                  </div>
                  
                  {/* Progress Bar */}
                  <div style={{ marginBottom: 24 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8, color: colors.gray[700] }}>
                      Прогресс разметки
                    </div>
                    <div style={{ height: 24, background: colors.gray[100], borderRadius: 12, overflow: 'hidden' }}>
                      <div style={{
                        height: '100%',
                        width: `${stats.completion_rate}%`,
                        background: `linear-gradient(90deg, ${colors.success}, ${colors.primary})`,
                        borderRadius: 12,
                        transition: 'width 0.5s',
                      }} />
                    </div>
                  </div>

                  {/* Tags */}
                  {Object.keys(stats.tags).length > 0 && (
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12, color: colors.gray[700] }}>
                        🏷️ Распределение тегов
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {Object.entries(stats.tags).map(([tag, count]) => {
                          const color = getTagColor(tag)
                          return (
                            <div key={tag} style={{
                              background: color.bg,
                              color: color.text,
                              padding: '6px 12px',
                              borderRadius: 16,
                              fontSize: 13,
                              fontWeight: 500,
                            }}>
                              {tag} <span style={{ opacity: 0.7 }}>({count})</span>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Metrics View */}
              {viewMode === 'metrics' && (
                <MetricsPanel datasetId={selectedDataset.id} datasetName={selectedDataset.name} />
              )}

              {/* A/B Test View */}
              {viewMode === 'ab-test' && (
                <ABTestPanel 
                  datasetId={selectedDataset.id} 
                  datasetName={selectedDataset.name}
                  samples={samples}
                />
              )}

              {/* Versions View */}
              {viewMode === 'versions' && (
                <VersionsPanel 
                  datasetId={selectedDataset.id} 
                  datasetName={selectedDataset.name}
                  onRefresh={() => fetchSamples(selectedDataset)}
                />
              )}

              {/* List View */}
              {viewMode === 'list' && (
                <>
                  {/* Filters */}
                  <div style={{ 
                    padding: '12px 24px',
                    borderBottom: `1px solid ${colors.gray[200]}`,
                    display: 'flex',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}>
                    <input
                      type="text"
                      placeholder="🔍 Поиск по семплам..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      style={{
                        flex: 1,
                        minWidth: 200,
                        padding: '8px 12px',
                        borderRadius: 6,
                        border: `1px solid ${colors.gray[300]}`,
                        fontSize: 13,
                      }}
                    />
                    <select
                      value={filterOutput}
                      onChange={e => setFilterOutput(e.target.value as any)}
                      style={{
                        padding: '8px 12px',
                        borderRadius: 6,
                        border: `1px solid ${colors.gray[300]}`,
                        fontSize: 13,
                        background: 'white',
                      }}
                    >
                      <option value="all">Все семплы</option>
                      <option value="with">С output</option>
                      <option value="without">Без output</option>
                    </select>
                    {stats && Object.keys(stats.tags).length > 0 && (
                      <select
                        value={filterTag}
                        onChange={e => setFilterTag(e.target.value)}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 6,
                          border: `1px solid ${colors.gray[300]}`,
                          fontSize: 13,
                          background: 'white',
                        }}
                      >
                        <option value="">Все теги</option>
                        {Object.keys(stats.tags).map(tag => (
                          <option key={tag} value={tag}>{tag}</option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Samples List */}
                  <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
                    {samples.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: 40, color: colors.gray[400] }}>
                        Семплы не найдены
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {samples.map((sample, idx) => (
                          <SampleCard
                            key={sample.id}
                            sample={sample}
                            index={idx}
                            isEditing={editingSample?.id === sample.id}
                            editOutput={editOutput}
                            editAnnotation={editAnnotation}
                            newTag={newTag}
                            onStartEdit={() => startEdit(sample)}
                            onCancelEdit={() => setEditingSample(null)}
                            onSave={handleSaveSample}
                            onOutputChange={setEditOutput}
                            onAnnotationChange={setEditAnnotation}
                            onNewTagChange={setNewTag}
                            onAddTag={(tag) => handleAddTag(sample, tag)}
                            onRemoveTag={(tag) => handleRemoveTag(sample, tag)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  )
}

// Tab Button Component
function TabButton({ 
  children, 
  active, 
  onClick, 
  ai 
}: { 
  children: React.ReactNode
  active: boolean
  onClick: () => void
  ai?: boolean
}) {
  const baseColor = ai ? colors.ai : colors.primary
  return (
    <button
      onClick={onClick}
      style={{
        padding: '6px 12px',
        borderRadius: 6,
        border: `1px solid ${active ? baseColor : colors.gray[300]}`,
        background: active 
          ? (ai ? `linear-gradient(135deg, ${colors.ai} 0%, ${colors.aiDark} 100%)` : baseColor)
          : 'white',
        color: active ? 'white' : colors.gray[600],
        cursor: 'pointer',
        fontSize: 12,
        fontWeight: active ? 600 : 400,
      }}
    >
      {children}
    </button>
  )
}

// Stat Card Component
function StatCard({ title, value, color }: { title: string; value: string | number; color: string }) {
  return (
    <div style={{
      background: `${color}10`,
      borderRadius: 12,
      padding: 16,
      textAlign: 'center',
    }}>
      <div style={{ fontSize: 28, fontWeight: 700, color }}>{value}</div>
      <div style={{ fontSize: 12, color: colors.gray[500], marginTop: 4 }}>{title}</div>
    </div>
  )
}

// Sample Card Component
function SampleCard({
  sample,
  index,
  isEditing,
  editOutput,
  editAnnotation,
  newTag,
  onStartEdit,
  onCancelEdit,
  onSave,
  onOutputChange,
  onAnnotationChange,
  onNewTagChange,
  onAddTag,
  onRemoveTag,
}: {
  sample: Sample
  index: number
  isEditing: boolean
  editOutput: string
  editAnnotation: string
  newTag: string
  onStartEdit: () => void
  onCancelEdit: () => void
  onSave: () => void
  onOutputChange: (v: string) => void
  onAnnotationChange: (v: string) => void
  onNewTagChange: (v: string) => void
  onAddTag: (tag: string) => void
  onRemoveTag: (tag: string) => void
}) {
  const tags = sample.metadata?.tags || []
  
  return (
    <div style={{
      border: `1px solid ${colors.gray[200]}`,
      borderRadius: 10,
      padding: 16,
      background: isEditing ? '#fefce8' : 'white',
    }}>
      {/* Header */}
      <div style={{ 
        display: 'flex', 
        justifyContent: 'space-between',
        marginBottom: 12,
        fontSize: 12,
        color: colors.gray[400],
      }}>
        <span>#{index + 1} • Row {sample.metadata?.row_index ?? '?'}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          {!isEditing && (
            <button
              onClick={onStartEdit}
              style={{
                padding: '4px 10px',
                borderRadius: 4,
                border: `1px solid ${colors.gray[200]}`,
                background: 'white',
                cursor: 'pointer',
                fontSize: 12,
              }}
            >
              ✏️ Редактировать
            </button>
          )}
        </div>
      </div>

      {/* Input */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: colors.primary, marginBottom: 4 }}>Вход (Input):</div>
        <div style={{ 
          background: colors.gray[50], 
          padding: 10, 
          borderRadius: 6, 
          fontSize: 14,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}>
          {sample.input?.raw || JSON.stringify(sample.input)}
        </div>
      </div>

      {/* Ground Truth */}
      {sample.ground_truth && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: colors.success, marginBottom: 4 }}>Эталон (Ground Truth):</div>
          <div style={{ 
            background: '#ecfdf5', 
            padding: 10, 
            borderRadius: 6, 
            fontSize: 14,
            whiteSpace: 'pre-wrap',
          }}>
            {sample.ground_truth?.label || sample.ground_truth?.expected_output || JSON.stringify(sample.ground_truth)}
          </div>
        </div>
      )}

      {/* Output */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: colors.warning, marginBottom: 4 }}>
          Выход (Output): {!sample.output && <span style={{ color: colors.gray[400], fontWeight: 400 }}>(не задан)</span>}
        </div>
        {isEditing ? (
          <textarea
            value={editOutput}
            onChange={e => onOutputChange(e.target.value)}
            placeholder="Введите ответ модели или предсказание..."
            style={{
              width: '100%',
              minHeight: 80,
              padding: 10,
              borderRadius: 6,
              border: `1px solid ${colors.gray[300]}`,
              fontSize: 14,
              resize: 'vertical',
              boxSizing: 'border-box',
            }}
          />
        ) : sample.output ? (
          <div style={{ 
            background: '#fef3c7', 
            padding: 10, 
            borderRadius: 6, 
            fontSize: 14,
            whiteSpace: 'pre-wrap',
          }}>
            {sample.output?.prediction || sample.output?.text || sample.output?.llm_generated || JSON.stringify(sample.output)}
          </div>
        ) : null}
      </div>

      {/* Annotation */}
      {(isEditing || sample.metadata?.annotation) && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: colors.gray[600], marginBottom: 4 }}>📝 Аннотация:</div>
          {isEditing ? (
            <textarea
              value={editAnnotation}
              onChange={e => onAnnotationChange(e.target.value)}
              placeholder="Добавьте заметки или комментарии..."
              style={{
                width: '100%',
                minHeight: 60,
                padding: 10,
                borderRadius: 6,
                border: `1px solid ${colors.gray[300]}`,
                fontSize: 14,
                resize: 'vertical',
                boxSizing: 'border-box',
              }}
            />
          ) : (
            <div style={{ 
              background: colors.gray[50], 
              padding: 10, 
              borderRadius: 6, 
              fontSize: 14,
              fontStyle: 'italic',
            }}>
              {sample.metadata?.annotation}
            </div>
          )}
        </div>
      )}

      {/* Tags */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, color: colors.gray[600], marginBottom: 6 }}>🏷️ Теги:</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {tags.map(tag => {
            const color = getTagColor(tag)
            return (
              <span 
                key={tag} 
                style={{
                  background: color.bg,
                  color: color.text,
                  padding: '4px 10px',
                  borderRadius: 12,
                  fontSize: 12,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {tag}
                <button
                  onClick={() => onRemoveTag(tag)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: 0,
                    fontSize: 14,
                    lineHeight: 1,
                    opacity: 0.6,
                  }}
                >
                  ×
                </button>
              </span>
            )
          })}
          <div style={{ display: 'flex', gap: 4 }}>
            <input
              type="text"
              placeholder="Добавить тег..."
              value={newTag}
              onChange={e => onNewTagChange(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { onAddTag(newTag); onNewTagChange('') } }}
              style={{
                width: 80,
                padding: '4px 8px',
                borderRadius: 6,
                border: `1px solid ${colors.gray[300]}`,
                fontSize: 12,
              }}
            />
            <button
              onClick={() => { onAddTag(newTag); onNewTagChange('') }}
              style={{
                padding: '4px 8px',
                borderRadius: 6,
                border: `1px solid ${colors.gray[300]}`,
                background: 'white',
                cursor: 'pointer',
                fontSize: 12,
              }}
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* Edit Actions */}
      {isEditing && (
        <div style={{ marginTop: 16, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button
            onClick={onCancelEdit}
            style={{
              padding: '8px 16px',
              borderRadius: 6,
              border: `1px solid ${colors.gray[300]}`,
              background: 'white',
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            Отмена
          </button>
          <button
            onClick={onSave}
            style={{
              padding: '8px 16px',
              borderRadius: 6,
              border: 'none',
              background: colors.success,
              color: 'white',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            💾 Сохранить
          </button>
        </div>
      )}
    </div>
  )
}
