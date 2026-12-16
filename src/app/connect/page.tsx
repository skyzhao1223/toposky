'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { Alert, Button, Empty, Input, Popconfirm, Select, Space, Spin, Statistic, Tabs, Tag, Typography, Upload } from 'antd'
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons'
import { useTopology } from '@/hooks/useTopology'
import { MAX_TOPOLOGY_BYTES } from '@/lib/onboarding'
import type { PreviewResult } from '@/lib/onboarding'
import { evidenceSummary, EVIDENCE_CAVEAT } from '@/lib/evidence'
import minimalTopology from '../../../examples/minimal/topology.json'
import styles from './connect.module.css'

const SAMPLE_TEXT = JSON.stringify(minimalTopology, null, 2)

function downloadSample() {
  const url = URL.createObjectURL(new Blob([`${SAMPLE_TEXT}\n`], { type: 'application/json;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'toposky-minimal-topology.json'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export default function ConnectPage() {
  // 接入页不隐式读取服务器：校验/导入操作自身从不发网。
  const { data, source, status, loading, error, refresh, loadPreview, resetPreview } = useTopology({ autoLoad: false })
  const [entry, setEntry] = useState('file')
  const [text, setText] = useState('')
  const [display, setDisplay] = useState('粘贴的 JSON')
  const [result, setResult] = useState<PreviewResult | null>(null)
  const [inputError, setInputError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [selectedNode, setSelectedNode] = useState<string | null>(null)
  const readGeneration = useRef(0)
  const evidence = evidenceSummary(data.relations)
  const nodeId = data.nodes.some((node) => node.id === selectedNode) ? selectedNode : data.nodes[0]?.id
  const isPreview = source.kind === 'file-preview'

  async function selectFile(file: File) {
    const currentRead = ++readGeneration.current
    setResult(null)
    setInputError(null)
    setText('')
    setDisplay(file.name)
    if (file.size === 0) {
      setReading(false)
      setInputError('文件为空，请选择包含 nodes 和 relations 的 JSON。')
      return false
    }
    if (file.size > MAX_TOPOLOGY_BYTES) {
      setReading(false)
      setInputError('文件超过 5 MiB 上限，未读取文件，也未改变当前拓扑。')
      return false
    }
    setReading(true)
    try {
      const content = await file.text()
      if (currentRead === readGeneration.current) setText(content)
    } catch {
      if (currentRead === readGeneration.current) setInputError('无法读取文件，请重新选择或使用粘贴入口。')
    } finally {
      if (currentRead === readGeneration.current) setReading(false)
    }
    return false // Antd Upload 永不自动上传。
  }

  function preview() {
    setInputError(null)
    const next = loadPreview(text, display)
    setResult(next)
    if (next.ok) setSelectedNode(next.data.nodes[0]?.id || null)
  }

  function fillSample() {
    readGeneration.current += 1
    setReading(false)
    setEntry('paste')
    setText(SAMPLE_TEXT)
    setDisplay('虚构最小样例（本地预览）')
    setResult(null)
    setInputError(null)
  }

  async function restore() {
    setResult(null)
    setInputError(null)
    try {
      await resetPreview({ confirmed: true })
    } catch {
      // 加载错误已进入共享快照，页面下方显示并提供明确重试。
    }
  }

  return (
    <div className="wb-page">
      <header className={`wb-header ${styles.connectHeader}`}>
        <div>
          <span className="wb-kicker">最小 JSON 接入</span>
          <h1 className="wb-title">先看清数据，再看影响</h1>
          <p className="wb-description">从少量节点和带出处的关系开始。选择或粘贴 JSON，校验通过后在本次浏览器内存中只读预览。</p>
        </div>
        <Space wrap>
          <Button className="wb-button" icon={<DownloadOutlined />} onClick={downloadSample}>下载虚构最小 JSON</Button>
          <Button className="wb-button" onClick={fillSample}>填入虚构样例</Button>
        </Space>
      </header>

      <section className={`wb-panel ${styles.boundary}`} aria-label="存储与只读边界">
        <Alert type="info" showIcon title="只读预览，不上传" description="只在当前标签页内存中使用。页面间可继续查看，刷新或关闭即丢失，不写服务器。" />
        <details className="wb-storage-details"><summary>查看存储与恢复边界</summary><p>文件与粘贴内容不写 localStorage 或 IndexedDB。静态演示也可预览，但不能保存；只有明确确认丢弃预览，才会恢复服务器数据或内置虚构样例，恢复失败保留可重试提示。</p></details>
      </section>

      <section className={`wb-panel ${styles.inputPanel}`} aria-label="选择或粘贴拓扑 JSON">
        <Typography.Title level={3}>1. 准备 JSON</Typography.Title>
        <Typography.Paragraph type="secondary">最大 5 MiB（UTF-8）。顶层包含 nodes 和 relations 数组；节点 id 唯一，关系 source / target 指向已有节点。选择文件和填入样例不会立即替换数据。</Typography.Paragraph>
        <Tabs activeKey={entry} onChange={(key) => {
          readGeneration.current += 1
          setReading(false)
          setEntry(key)
          setResult(null)
          setInputError(null)
        }} items={[
          {
            key: 'file', label: '选择 JSON 文件', children: (
              <Space orientation="vertical">
                <Upload accept=".json,application/json" beforeUpload={selectFile} showUploadList={false} maxCount={1}>
                  <Button className="wb-button" icon={<UploadOutlined />} loading={reading}>选择本地文件（不会上传）</Button>
                </Upload>
                <Typography.Text>{text && entry === 'file' ? `待校验：${display}` : '尚未选择有效文件；读取后点击「校验并预览」。'}</Typography.Text>
              </Space>
            ),
          },
          {
            key: 'paste', label: '粘贴 JSON', children: (
              <Input.TextArea aria-label="拓扑 JSON 内容" value={text} rows={12} placeholder={'{\n  "nodes": [],\n  "relations": []\n}'} onChange={(event) => {
                readGeneration.current += 1
                setReading(false)
                setText(event.target.value)
                setDisplay('粘贴的 JSON')
                setResult(null)
                setInputError(null)
              }} spellCheck={false} />
            ),
          },
        ]} />
        <Space wrap>
          <Button className="wb-button" type="primary" onClick={preview} disabled={reading || Boolean(inputError) || !text.trim()}>校验并预览</Button>
          <Typography.Text type="secondary">校验失败不会改变已有数据；此操作不保存。</Typography.Text>
        </Space>
        {inputError && <Alert type="error" showIcon title={inputError} />}
        {result && !result.ok && <Alert type="error" showIcon title="校验失败，原有数据保持不变" description={
          <ul>{result.errors.slice(0, 50).map((message, index) => <li key={index}>{message}</li>)}{result.errors.length > 50 && <li>另有 {result.errors.length - 50} 项错误。</li>}</ul>
        } />}
        {result?.ok && <Alert type="success" showIcon title="校验通过，已切换为本地只读预览" description="前往影响分析使用这份内存数据；不会触发服务器保存。" />}
        {result && result.warnings.length > 0 && <Alert type="warning" showIcon title={`校验提醒（${result.warnings.length} 项）`} description={
          <ul>{result.warnings.slice(0, 20).map((message, index) => <li key={index}>{message}</li>)}{result.warnings.length > 20 && <li>另有 {result.warnings.length - 20} 项提醒。</li>}</ul>
        } />}
      </section>

      <section className="wb-panel" aria-label="当前数据预览">
        <Typography.Title level={3}>2. 查看当前数据</Typography.Title>
        <Space wrap>
          <span className={`wb-status ${isPreview ? 'is-warning' : ''}`}>{isPreview ? '本地 JSON 预览' : source.kind === 'demo' ? '虚构样例' : '服务器数据'}</span>
          <Tag>{source.readonly ? '只读' : '服务器来源（接入页不提供保存）'}</Tag>
          <Typography.Text>{source.display}{status === 'idle' ? '（尚未加载）' : ''}</Typography.Text>
        </Space>
        {error && <Alert type="error" showIcon title="来源加载失败" description={error} action={<Button className="wb-button" onClick={refresh} loading={loading}>明确重试</Button>} />}
        {loading && status !== 'ready' ? <div className="wb-panel-inline" role="status" aria-live="polite"><Spin size="small" /> 正在读取来源，统计在加载完成前不显示。</div> : status === 'idle' ? <Empty description="选择或粘贴 JSON 开始；也可填入严格虚构的最小样例。" /> : error ? <Empty description="来源加载失败，未展示统计；请重试或先校验一份本地 JSON。" /> : <>
          <Space wrap size="large">
            <Statistic title="节点" value={data.nodes.length} />
            <Statistic title="关系" value={data.relations.length} />
            <Statistic title="有支持记录" value={evidence.byVerdict.supports} />
            <Statistic title="待查（absent）" value={evidence.byVerdict.absent} />
            <Statistic title="有反证（refutes）" value={evidence.byVerdict.refutes} />
          </Space>
          <Typography.Paragraph type="secondary">{EVIDENCE_CAVEAT} 此处展示录入记录，不代表运行时重新核实；下载样例中的所有证据都是虚构教学内容。</Typography.Paragraph>
          {data.nodes.length > 0 ? <Space wrap>
            <Select aria-label="影响分析起点" value={nodeId} onChange={setSelectedNode} showSearch optionFilterProp="label" options={data.nodes.map((node) => ({ value: node.id, label: node.name }))} popupMatchSelectWidth={false} />
            <Link className="wb-button" href={`/impact?node=${encodeURIComponent(nodeId || '')}`} prefetch={false}>查看这个节点的影响 →</Link>
          </Space> : <Empty description="当前拓扑没有节点，可补充节点后重新校验。" />}
        </>}
        {isPreview && <Popconfirm title={process.env.NEXT_PUBLIC_DEMO === '1' ? '恢复内置虚构样例？' : '恢复服务器数据？'} description="这将丢弃当前内存预览，不会上传或保存它。恢复失败时可明确重试。" onConfirm={restore} okText="确认丢弃并恢复" cancelText="保留预览">
          <Button className="wb-button" loading={loading}>丢弃预览，恢复{process.env.NEXT_PUBLIC_DEMO === '1' ? '虚构样例' : '服务器'}</Button>
        </Popconfirm>}
      </section>

      <section className="wb-panel" aria-label="接入能力边界">
        <Typography.Title level={3}>下一步与能力边界</Typography.Title>
        <Typography.Paragraph>先维护少量节点、source / target 和关系 evidence，再进入影响分析。absent 是待查，不是删除依据；refutes 才表示有反证。</Typography.Paragraph>
        <Typography.Paragraph type="secondary">本流程没有自动采集、云同步或登录隔离。要持久保存自己的实例数据，应在私有环境按接入教程配置实例 JSON；接入页不会调用写入 API，也不会把本地预览转换成可写数据。</Typography.Paragraph>
      </section>
    </div>
  )
}
