// Vercel's Express detector requires an explicit Express entry point at the root.
import express from 'express'
import deployment from './backend/src/server.js'

const app=express()
app.disable('x-powered-by')
app.use(deployment)
export default app
