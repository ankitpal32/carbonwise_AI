/**
 * CarbonWise AI — Production HTTP Server
 *
 * Serves the compiled React SPA static assets from dist/ and handles
 * the /api/coach serverless proxy route directly via Node.js native HTTP.
 * Zero external runtime dependencies required.
 */

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import coachHandler from './api/coach.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const DIST_DIR = path.resolve(__dirname, 'dist')

const PORT = parseInt(process.env.PORT || '5173', 10)
const HOST = process.env.HOST || '0.0.0.0'
const MAX_BODY_SIZE = 64 * 1024 // 64 KB safety limit

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '1; mode=block',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https:; connect-src 'self' https://api.open-meteo.com https://air-quality-api.open-meteo.com https://api.openweathermap.org https://api.bigdatacloud.net https://vitals.vercel-insights.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self';",
}

/**
 * Apply common security headers to the response
 */
function applySecurityHeaders(res) {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(key, value)
  }
}

/**
 * Handle incoming API requests (/api/coach)
 */
async function handleApiRequest(req, res) {
  let bodyStr = ''
  let exceeded = false

  req.on('data', (chunk) => {
    bodyStr += chunk
    if (bodyStr.length > MAX_BODY_SIZE) {
      exceeded = true
      res.writeHead(413, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Payload Too Large' }))
      req.destroy()
    }
  })

  req.on('end', async () => {
    if (exceeded) return

    // Emulate serverless req/res helpers for coachHandler
    const wrappedReq = {
      method: req.method,
      headers: req.headers,
      body: bodyStr,
    }

    const wrappedRes = {
      setHeader(key, val) {
        res.setHeader(key, val)
      },
      status(statusCode) {
        res.statusCode = statusCode
        return {
          json(payload) {
            applySecurityHeaders(res)
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(payload))
          },
          end(data) {
            applySecurityHeaders(res)
            res.end(data)
          },
        }
      },
    }

    try {
      await coachHandler(wrappedReq, wrappedRes)
    } catch (err) {
      console.error('[Server Error] Unhandled coach handler exception:', err)
      if (!res.writableEnded) {
        applySecurityHeaders(res)
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'Internal Server Error', message: err.message }))
      }
    }
  })
}

/**
 * Safely serve static files from dist/ or fallback to index.html (SPA routing)
 */
function serveStaticFile(req, res, pathname) {
  // Decode URL and prevent directory traversal
  let safePath
  try {
    const decodedPath = decodeURIComponent(pathname)
    safePath = path.normalize(path.join(DIST_DIR, decodedPath))
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain' })
    res.end('Bad Request')
    return
  }

  // Ensure path is inside DIST_DIR
  if (!safePath.startsWith(DIST_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' })
    res.end('Forbidden')
    return
  }

  fs.stat(safePath, (err, stats) => {
    let filePathToServe = safePath
    let isFallback = false

    if (!err && stats.isDirectory()) {
      filePathToServe = path.join(safePath, 'index.html')
    } else if (err || !stats.isFile()) {
      // File not found; fallback to dist/index.html for client-side React routes
      filePathToServe = path.join(DIST_DIR, 'index.html')
      isFallback = true
    }

    fs.stat(filePathToServe, (statErr, finalStats) => {
      if (statErr || !finalStats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('Not Found. Ensure "npm run build" has been executed.')
        return
      }

      const ext = path.extname(filePathToServe).toLowerCase()
      const contentType = MIME_TYPES[ext] || 'application/octet-stream'

      applySecurityHeaders(res)
      res.setHeader('Content-Type', contentType)

      // Caching strategy: immutable for hashed assets, revalidate for HTML
      if (pathname.startsWith('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      } else {
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
      }

      const stream = fs.createReadStream(filePathToServe)
      stream.on('error', (streamErr) => {
        console.error('[Static Stream Error]:', streamErr)
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'text/plain' })
          res.end('Internal Server Error')
        }
      })
      stream.pipe(res)
    })
  })
}

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const pathname = parsedUrl.pathname

  // Healthcheck endpoint
  if (pathname === '/healthz' || pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ status: 'healthy', uptime: process.uptime() }))
    return
  }

  // API routing
  if (pathname === '/api/coach' || pathname.startsWith('/api/coach/')) {
    handleApiRequest(req, res)
    return
  }

  // Static files and SPA fallback
  serveStaticFile(req, res, pathname)
})

server.listen(PORT, HOST, () => {
  console.log(`CarbonWise AI is running at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`)
  console.log(`Environment: ${process.env.NODE_ENV || 'production'}`)
  console.log(`Gemini Model: ${process.env.GEMINI_MODEL || 'gemini-3.8-flash'}`)
})

// Graceful termination
const shutdown = (signal) => {
  console.log(`Received ${signal}. Shutting down server...`)
  server.close(() => {
    console.log('Server successfully stopped.')
    process.exit(0)
  })
  setTimeout(() => {
    console.error('Forced shutdown due to timeout.')
    process.exit(1)
  }, 5000)
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
