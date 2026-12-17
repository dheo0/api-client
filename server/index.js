import express from 'express'
import SwaggerParser from '@apidevtools/swagger-parser'
import YAML from 'yaml'

const app = express()
app.use(express.json({ limit: '10mb' }))

// 브라우저 CORS 우회용 프록시
app.post('/api/send', async (req, res) => {
  const { method = 'GET', url, headers, body } = req.body
  const t = Date.now()
  try {
    const hasBody = body && !['GET', 'HEAD'].includes(method.toUpperCase())
    const r = await fetch(url, { method, headers, body: hasBody ? body : undefined })
    res.json({ status: r.status, headers: Object.fromEntries(r.headers), body: await r.text(), ms: Date.now() - t })
  } catch (e) {
    res.status(502).json({ message: e.cause?.message || e.message })
  }
})

// ponytail: 단순 샘플 생성(oneOf/allOf 미반영)
const sample = (s, d = 0) => {
  if (!s || d > 5) return null
  if (s.example !== undefined) return s.example
  if (s.properties || s.type === 'object') return Object.fromEntries(Object.entries(s.properties || {}).map(([k, v]) => [k, sample(v, d + 1)]))
  if (s.type === 'array') return [sample(s.items, d + 1)]
  if (s.type === 'integer' || s.type === 'number') return 0
  if (s.type === 'boolean') return false
  return 'string'
}

// source = OpenAPI(2/3) URL 또는 JSON/YAML 원문
app.post('/api/import', async (req, res) => {
  try {
    const src = req.body.source.trim()
    const api = await SwaggerParser.dereference(src.startsWith('http') ? src : YAML.parse(src)) // YAML은 JSON 상위집합
    // servers가 없으면 스펙을 불러온 주소의 origin, 상대 경로면 스펙 URL 기준으로 해석 (Swagger UI와 동일)
    const abs = u => (src.startsWith('http') ? new URL(u, src).href : u)
    const base = abs(api.servers?.[0]?.url ?? (api.host ? `${api.schemes?.[0] || 'https'}://${api.host}${api.basePath || ''}` : '/')).replace(/\/$/, '')
    const items = []
    for (const [path, pi] of Object.entries(api.paths || {}))
      for (const [m, op] of Object.entries(pi)) {
        if (!['get', 'post', 'put', 'patch', 'delete', 'head', 'options'].includes(m)) continue
        const headers = {}
        let body = ''
        const rb = op.requestBody?.content // OAS3
        if (rb) { const [ct, v] = Object.entries(rb)[0]; headers['Content-Type'] = ct; body = JSON.stringify(sample(v.schema), null, 2) }
        const p2 = op.parameters?.find(p => p.in === 'body') // Swagger 2
        if (p2) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(sample(p2.schema), null, 2) }
        const query = {}, queryMeta = {} // in: query 파라미터 (경로 공통 + 오퍼레이션) + 직렬화 방식(style/explode)
        // Swagger 2 collectionFormat → OAS3 style/explode. ponytail: tsv는 csv로 근사
        const SW2 = { csv: ['form', false], multi: ['form', true], ssv: ['spaceDelimited', false], pipes: ['pipeDelimited', false], tsv: ['form', false] }
        const val = (sc, ex) => ex ?? sc?.default ?? sc?.example ?? sc?.enum?.[0] ?? (sc?.type === 'array' ? [] : sc?.type === 'object' && sc.properties ? Object.fromEntries(Object.entries(sc.properties).map(([k, v]) => [k, val(v)])) : '')
        for (const prm of [...(pi.parameters || []), ...(op.parameters || [])].filter(x => x.in === 'query')) {
          const content = prm.content && Object.values(prm.content)[0] // content 파라미터: 값 전체가 JSON 문자열
          const sch = content?.schema ?? prm.schema ?? prm // Swagger 2는 schema 없이 type/default가 파라미터에 직접 있음
          let style, explode
          if (content) style = 'json'
          else if (prm.schema === undefined) [style, explode] = SW2[prm.collectionFormat || 'csv'] ?? ['form', false] // Swagger 2 (기본 csv)
          else { style = prm.style ?? 'form'; explode = prm.explode ?? style === 'form' }
          if (!content && sch.type === 'object' && sch.properties && style === 'form' && explode) // form/explode 객체는 속성별 파라미터로 펼침 (Swagger UI와 동일)
            for (const [k, v] of Object.entries(sch.properties)) query[k] = val(v)
          else { query[prm.name] = val(sch, prm.example); queryMeta[prm.name] = { style, explode } }
        }
        items.push({ name: op.summary || op.operationId || `${m} ${path}`, method: m.toUpperCase(), url: (base + '/' + path).replace(/(^|[^:])\/{2,}/g, '$1/'), headers, body, query, queryMeta })
      }
    res.json(items)
  } catch (e) {
    res.status(400).json({ message: '파싱 실패: ' + e.message })
  }
})

app.listen(8080, '127.0.0.1', () => console.log('http://127.0.0.1:8080'))
