import { createApp } from 'vue'
import App from './App.vue'
import 'kit-ui-js/kit.css'
import './styles/base.css'

import { installKitUi } from './lib/kit-ui'

const app = createApp(App)
installKitUi(app)
app.mount('#app')
