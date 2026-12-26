import 'dotenv/config'
import { createApp } from './app.js'
import { loadConfig } from './config.js'

const config = loadConfig(process.env)
const app = createApp({ config })

app.listen(config.port, '0.0.0.0', () => {
  console.log(JSON.stringify({
    event: 'server_started',
    port: config.port,
    aiEnabled: config.aiEnabled,
  }))
})
