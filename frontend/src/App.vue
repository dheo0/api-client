<script setup>
import { ref, watch, computed } from 'vue'

const post = (url, body) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async r => { if (!r.ok) throw new Error((await r.json()).message || r.statusText); return r.json() })

const toText = h => Object.entries(h || {}).map(([k, v]) => `${k}: ${v}`).join('\n')
const toObj = t => Object.fromEntries(t.split('\n').filter(l => l.includes(':')).map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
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
const res = ref(null)
const src = ref('')
const side = ref('collection')
const reqTab = ref('headers')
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
const formatBody = () => { try { cur.value.body = JSON.stringify(JSON.parse(cur.value.body), null, 2) } catch { notify('올바른 JSON이 아니라 정리할 수 없습니다') } }

const resBody = computed(() => (res.value?.body ? pretty(res.value.body) : ''))

const pick = (it, r = null) => { cur.value = { name: it.name || '', method: it.method, url: it.url, body: it.body || '' }; hdr.value = toText(it.headers); res.value = r }

async function doImport() {
  importing.value = true
  try {
    const got = await post('/api/import', { source: src.value })
    items.value.push(...got); src.value = ''; notify(`${got.length}개 요청을 가져왔습니다`)
  } catch (e) { notify(e.message) } finally { importing.value = false }
}

async function send() {
  const req = { method: cur.value.method, url: cur.value.url, headers: toObj(hdr.value), body: cur.value.body }
  sending.value = true
  try { res.value = await post('/api/send', req) } catch (e) { res.value = { error: e.message } }
  sending.value = false
  history.value = [{ id: Date.now(), ts: new Date().toLocaleString('ko-KR'), req, res: res.value }, ...history.value].slice(0, 100)
}

function save() {
  items.value.push({ ...cur.value, name: cur.value.name || cur.value.url, headers: toObj(hdr.value) })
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
        <div class="pa-3">
          <v-textarea v-model="src" label="OpenAPI URL 또는 JSON/YAML" rows="3" density="compact" hide-details auto-grow max-rows="8" />
          <v-btn class="mt-2" block color="primary" prepend-icon="mdi-import" :loading="importing" :disabled="!src.trim()" @click="doImport">OpenAPI 가져오기</v-btn>
        </div>
        <v-list density="compact">
          <v-list-item v-for="(it, i) in items" :key="i" :title="it.name" :subtitle="it.url" @click="pick(it)">
            <template #prepend><v-chip size="x-small" label :color="mColor[it.method]" class="mr-3 justify-center" style="width:62px">{{ it.method }}</v-chip></template>
            <template #append><v-btn icon="mdi-close" size="x-small" variant="text" @click.stop="items.splice(i, 1)" /></template>
          </v-list-item>
        </v-list>
        <div v-if="items.length" class="pa-3"><v-btn block variant="text" color="error" @click="items = []">전체 삭제</v-btn></div>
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

        <v-tabs v-model="reqTab" class="mt-3"><v-tab value="headers">Headers</v-tab><v-tab value="body">Body</v-tab></v-tabs>
        <v-textarea v-if="reqTab === 'headers'" v-model="hdr" placeholder="Header-Name: value" rows="5" variant="outlined" class="mt-3 mono" hide-details />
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
