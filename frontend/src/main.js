import { createApp } from 'vue'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components' // ponytail: 전체 import, 번들 크기 문제되면 vite-plugin-vuetify로 트리쉐이킹
import * as directives from 'vuetify/directives'
import 'vuetify/styles'
import '@mdi/font/css/materialdesignicons.css'
import App from './App.vue'

createApp(App).use(createVuetify({ components, directives, theme: { defaultTheme: 'dark' } })).mount('#app')
