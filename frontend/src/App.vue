<script setup>
import { ref, watch, computed } from 'vue'

const post = (url, body) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async r => { if (!r.ok) throw new Error((await r.json()).message || r.statusText); return r.json() })

const toText = h => Object.entries(h || {}).map(([k, v]) => `${k}: ${v}`).join('\n')
const toObj = t => Object.fromEntries(t.split('\n').filter(l => l.includes(':')).map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
// Params(JSON 객체) → 쿼리스트링. 배열은 키 반복(a=1&a=2), 빈 값/빈 배열/null은 제외 (Swagger UI와 동일)
const parseQuery = t => {
  if (!t.trim()) return {}
  const o = JSON.parse(t)
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('JSON 객체({ ... })여야 합니다')
  return o
}
// 파라미터별 style/explode(가져올 때 스펙에서 읽음)대로 직렬화 — Swagger UI와 동일. 메타가 없으면 form+explode
const enc = encodeURIComponent
const str = x => (typeof x === 'object' ? JSON.stringify(x) : String(x))
const empty = x => x === '' || x == null || (Array.isArray(x) && !x.length)
const serialize = (k, v, { style = 'form', explode = true } = {}) => {
  if (style === 'json') return [`${enc(k)}=${enc(JSON.stringify(v))}`]
  if (Array.isArray(v)) {
    const a = v.filter(x => !empty(x)).map(str)
    if (!a.length) return []
    if (style === 'form' && explode) return a.map(x => `${enc(k)}=${enc(x)}`)
    return [`${enc(k)}=${a.map(enc).join({ spaceDelimited: '%20', pipeDelimited: '%7C' }[style] ?? ',')}`]
  }
  if (v && typeof v === 'object') {
    const e = Object.entries(v).filter(([, x]) => !empty(x))
    if (style === 'deepObject') return e.map(([p, x]) => `${enc(`${k}[${p}]`)}=${enc(str(x))}`)
    if (style === 'form' && explode) return e.map(([p, x]) => `${enc(p)}=${enc(str(x))}`)
    return e.length ? [`${enc(k)}=${e.flatMap(([p, x]) => [enc(p), enc(str(x))]).join(',')}`] : []
  }
  return [`${enc(k)}=${enc(str(v))}`]
}
const withQuery = (url, q, meta = {}) => {
  const e = Object.entries(q).filter(([, v]) => !empty(v)).flatMap(([k, v]) => serialize(k, v, meta[k]))
  return e.length ? url + (url.includes('?') ? '&' : '?') + e.join('&') : url
}
const qToText = q => (q && Object.keys(q).length ? JSON.stringify(q, null, 2) : '')
const pretty = s => { try { return JSON.stringify(JSON.parse(s), null, 2) } catch { return s } }
const load = k => JSON.parse(localStorage[k] || '[]')
const mColor = { GET: 'green', POST: 'orange', PUT: 'blue', PATCH: 'purple', DELETE: 'red' }
const sColor = s => (s < 300 ? 'success' : s < 400 ? 'info' : s < 500 ? 'warning' : 'error')

const items = ref(load('items'))
const history = ref(load('history'))
watch(items, v => (localStorage.items = JSON.stringify(v)), { deep: true })
watch(history, v => (localStorage.history = JSON.stringify(v)), { deep: true })

const cur = ref({ name: '', method: 'GET', url: '', body: '' })
const hdr = ref('')
const qry = ref('') // Query Params (JSON 객체 문자열)
const qmeta = ref({}) // 파라미터별 직렬화 방식 {name: {style, explode}}, 가져올 때 채워짐
const res = ref(null)
const src = ref('')
const side = ref('collection')
const reqTab = ref('params')
const resTab = ref('body')
const sending = ref(false)
const importing = ref(false)
const snack = ref({ show: false, text: '' })
const notify = text => (snack.value = { show: true, text })

// JSON처럼 보이는 body만 검사 (form 등 다른 형식은 무시)
const bodyErr = computed(() => {
  const b = cur.value.body?.trim()
  if (!b || !/^[{[]/.test(b)) return ''
  try { JSON.parse(b); return '' } catch (e) { return 'JSON 오류: ' + e.message }
})
const qryErr = computed(() => { try { parseQuery(qry.value); return '' } catch (e) { return 'JSON 오류: ' + e.message } })
const formatQry = () => { try { qry.value = JSON.stringify(parseQuery(qry.value), null, 2) } catch { notify('올바른 JSON 객체가 아니라 정리할 수 없습니다') } }
const formatBody = () => { try { cur.value.body = JSON.stringify(JSON.parse(cur.value.body), null, 2) } catch { notify('올바른 JSON이 아니라 정리할 수 없습니다') } }

// 같은 URL(엔드포인트)끼리 폴더로 묶음. i = items 내 원래 인덱스(삭제용)
const opened = ref([])
watch(side, () => (opened.value = [])) // 탭 전환 시 폴더 모두 닫기
const pathOf = u => { try { return decodeURIComponent(new URL(u).pathname) } catch { return u } }
const groups = computed(() => {
  const m = new Map()
  items.value.forEach((it, i) => { if (!m.has(it.url)) m.set(it.url, []); m.get(it.url).push({ it, i }) })
  return [...m].map(([url, entries]) => ({ url, title: pathOf(url), entries }))
})

const resBody = computed(() => (res.value?.body ? pretty(res.value.body) : ''))

const pick = (it, r = null) => { cur.value = { name: it.name || '', method: it.method, url: it.url, body: it.body || '' }; hdr.value = toText(it.headers); qry.value = qToText(it.query); qmeta.value = it.queryMeta || {}; res.value = r }

async function doImport() {
  importing.value = true
  try {
    const got = await post('/api/import', { source: src.value })
    items.value.push(...got); opened.value = []; src.value = ''; notify(`${got.length}개 요청을 가져왔습니다`)
  } catch (e) { notify(e.message) } finally { importing.value = false }
}

async function send() {
  let q
  try { q = parseQuery(qry.value) } catch (e) { return notify('Params JSON 오류: ' + e.message) }
  const req = { method: cur.value.method, url: withQuery(cur.value.url, q, qmeta.value), headers: toObj(hdr.value), body: cur.value.body }
  sending.value = true
  try { res.value = await post('/api/send', req) } catch (e) { res.value = { error: e.message } }
  sending.value = false
  history.value = [{ id: Date.now(), ts: new Date().toLocaleString('ko-KR'), req, res: res.value }, ...history.value].slice(0, 100)
}

function save() {
  let query
  try { query = parseQuery(qry.value) } catch (e) { return notify('Params JSON 오류: ' + e.message) }
  items.value.push({ ...cur.value, name: cur.value.name || cur.value.url, headers: toObj(hdr.value), query, queryMeta: qmeta.value })
  notify('저장했습니다'); side.value = 'collection'
}
</script>

<template>
  <v-app>
    <v-navigation-drawer permanent width="360">
      <v-tabs v-model="side" grow color="primary">
        <v-tab value="collection">컬렉션 ({{ items.length }})</v-tab>
        <v-tab value="history">히스토리 ({{ history.length }})</v-tab>
      </v-tabs>

      <div v-if="side === 'collection'">
        <div class="d-flex align-center px-3 pt-2">
          <span class="text-caption text-medium-emphasis">{{ groups.length }}개 엔드포인트</span>
          <v-spacer />
          <v-btn v-if="items.length" size="small" variant="text" color="error" prepend-icon="mdi-delete-sweep" @click="items = []; opened = []">전체 삭제</v-btn>
        </div>
        <div class="pa-3">
          <v-textarea v-model="src" label="OpenAPI URL 또는 JSON/YAML" rows="3" density="compact" hide-details auto-grow max-rows="8" />
          <v-btn class="mt-2" block color="primary" prepend-icon="mdi-import" :loading="importing" :disabled="!src.trim()" @click="doImport">OpenAPI 가져오기</v-btn>
        </div>
        <v-list v-model:opened="opened" density="compact">
          <template v-for="g in groups" :key="g.url">
            <v-list-group v-if="g.entries.length > 1" :value="g.url">
              <template #activator="{ props }">
                <v-list-item v-bind="props" :title="g.title" prepend-icon="mdi-folder-outline">
                  <template #append="{ isOpen }">
                    <v-chip size="x-small" class="mr-2">{{ g.entries.length }}</v-chip>
                    <v-icon :icon="isOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'" />
                  </template>
                </v-list-item>
              </template>
              <v-list-item v-for="e in g.entries" :key="e.i" :title="e.it.name" @click="pick(e.it)">
                <template #prepend><v-chip size="x-small" label :color="mColor[e.it.method]" class="mr-3 justify-center" style="width:62px">{{ e.it.method }}</v-chip></template>
                <template #append><v-btn icon="mdi-close" size="x-small" variant="text" @click.stop="items.splice(e.i, 1)" /></template>
              </v-list-item>
            </v-list-group>
            <v-list-item v-else :title="g.entries[0].it.name" :subtitle="g.title" @click="pick(g.entries[0].it)">
              <template #prepend><v-chip size="x-small" label :color="mColor[g.entries[0].it.method]" class="mr-3 justify-center" style="width:62px">{{ g.entries[0].it.method }}</v-chip></template>
              <template #append><v-btn icon="mdi-close" size="x-small" variant="text" @click.stop="items.splice(g.entries[0].i, 1)" /></template>
            </v-list-item>
          </template>
        </v-list>
      </div>

      <div v-else>
        <v-list density="compact">
          <v-list-item v-for="h in history" :key="h.id" :title="h.req.url" :subtitle="h.ts" @click="pick(h.req, h.res)">
            <template #prepend><v-chip size="x-small" label :color="mColor[h.req.method]" class="mr-3 justify-center" style="width:62px">{{ h.req.method }}</v-chip></template>
            <template #append><v-chip size="x-small" :color="h.res.error ? 'error' : sColor(h.res.status)">{{ h.res.error ? 'ERR' : h.res.status }}</v-chip></template>
          </v-list-item>
        </v-list>
        <div v-if="!history.length" class="pa-6 text-center text-medium-emphasis">아직 실행한 요청이 없습니다</div>
        <div v-else class="pa-3"><v-btn block variant="text" color="error" @click="history = []">히스토리 삭제</v-btn></div>
      </div>
    </v-navigation-drawer>

    <v-main>
      <v-container fluid>
        <v-row dense>
          <v-col cols="12" sm="auto" style="min-width:130px">
            <v-select v-model="cur.method" :items="['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']" hide-details variant="outlined" density="comfortable" />
          </v-col>
          <v-col><v-text-field v-model="cur.url" placeholder="https://..." hide-details variant="outlined" density="comfortable" @keyup.enter="send" /></v-col>
          <v-col cols="auto" class="d-flex ga-2">
            <v-btn color="primary" size="large" :loading="sending" :disabled="!cur.url" @click="send">Send</v-btn>
            <v-btn size="large" variant="tonal" :disabled="!cur.url" @click="save">Save</v-btn>
          </v-col>
        </v-row>

        <v-tabs v-model="reqTab" class="mt-3"><v-tab value="params">Params</v-tab><v-tab value="headers">Headers</v-tab><v-tab value="body">Body</v-tab></v-tabs>
        <div v-if="reqTab === 'params'" class="mt-3">
          <div class="d-flex align-center mb-2">
            <v-chip v-if="qry.trim()" size="small" label :color="qryErr ? 'error' : 'success'" variant="tonal">{{ qryErr ? '유효하지 않은 JSON' : '유효한 JSON' }}</v-chip>
            <v-spacer />
            <v-btn size="small" variant="tonal" prepend-icon="mdi-code-braces" :disabled="!qry.trim()" @click="formatQry">Format</v-btn>
          </div>
          <v-textarea v-model="qry" placeholder='{ "status": "available", "page": 1, "tags": ["a", "b"] }' rows="8" variant="outlined" class="mono" :error-messages="qryErr" auto-grow />
        </div>
        <v-textarea v-else-if="reqTab === 'headers'" v-model="hdr" placeholder="Header-Name: value" rows="5" variant="outlined" class="mt-3 mono" hide-details />
        <div v-else class="mt-3">
          <div class="d-flex align-center mb-2">
            <v-chip v-if="cur.body?.trim()" size="small" label :color="bodyErr ? 'error' : 'success'" variant="tonal">{{ bodyErr ? '유효하지 않은 JSON' : '유효한 JSON' }}</v-chip>
            <v-spacer />
            <v-btn size="small" variant="tonal" prepend-icon="mdi-code-braces" :disabled="!cur.body?.trim()" @click="formatBody">Format</v-btn>
          </div>
          <v-textarea v-model="cur.body" placeholder='{ "key": "value" }' rows="14" variant="outlined" class="mono" :error-messages="bodyErr" auto-grow />
        </div>

        <v-card v-if="res" class="mt-6" variant="outlined">
          <v-card-title class="d-flex align-center ga-3">
            Response
            <v-chip v-if="res.error" color="error" label>ERROR</v-chip>
            <template v-else>
              <v-chip :color="sColor(res.status)" label>{{ res.status }}</v-chip>
              <v-chip variant="tonal" label>{{ res.ms }} ms</v-chip>
            </template>
          </v-card-title>
          <v-alert v-if="res.error" type="error" variant="tonal" class="ma-4">{{ res.error }}</v-alert>
          <template v-else>
            <v-tabs v-model="resTab"><v-tab value="body">Body</v-tab><v-tab value="headers">Headers</v-tab></v-tabs>
            <pre class="mono pa-4 res">{{ resTab === 'body' ? resBody : toText(res.headers) }}</pre>
          </template>
        </v-card>
      </v-container>
    </v-main>

    <v-snackbar v-model="snack.show" timeout="2500">{{ snack.text }}</v-snackbar>
  </v-app>
</template>

<style>
.mono textarea, .mono { font-family: ui-monospace, Menlo, monospace; font-size: 13px; }
.res { white-space: pre-wrap; word-break: break-all; max-height: 50vh; overflow: auto; }
</style>
