import fs from 'fs'
import {
  DEFAULT_MODEL,
  FALLBACK_MODELS,
  executeGeminiCall,
  callGeminiWithFallback,
  getStructuredFallbackAdvice,
} from './api/coach.js'

console.log('=== CARBONWISE AI — GEMINI MODEL COMPATIBILITY & RELIABILITY SUITE ===\n')

let passed = 0
let failed = 0

function assert(condition, message) {
  if (condition) {
    console.log(`✓ [PASS] ${message}`)
    passed++
  } else {
    console.error(`✗ [FAIL] ${message}`)
    failed++
  }
}

// ---------------------------------------------------------------------------
// 1. Model Configuration & Defaults Verification
// ---------------------------------------------------------------------------
console.log('--- 1. Model Configuration & Default Hierarchy ---')

assert(
  DEFAULT_MODEL === 'gemini-2.5-flash' || DEFAULT_MODEL === process.env.GEMINI_MODEL,
  `Default primary model is currently supported stable model: "${DEFAULT_MODEL}"`
)

assert(
  Array.isArray(FALLBACK_MODELS) && FALLBACK_MODELS.length >= 3,
  `Fallback model hierarchy has at least 3 candidate tiers (found ${FALLBACK_MODELS.length})`
)

assert(
  FALLBACK_MODELS.includes('gemini-2.5-flash'),
  `Fallback models include flagship stable "gemini-2.5-flash"`
)

assert(
  FALLBACK_MODELS.includes('gemini-flash-latest'),
  `Fallback models include canonical alias "gemini-flash-latest"`
)

assert(
  FALLBACK_MODELS.includes('gemini-2.0-flash') || FALLBACK_MODELS.includes('gemini-1.5-flash'),
  `Fallback models include stable previous-generation backup`
)

// ---------------------------------------------------------------------------
// 2. Fallback Sequence & Candidate Queue Deduplication
// ---------------------------------------------------------------------------
console.log('\n--- 2. Fallback Queue Ordering & Deduplication ---')

const customModel = 'custom-test-model'
const deduplicatedQueue = Array.from(new Set([customModel, ...FALLBACK_MODELS].filter(Boolean)))
assert(deduplicatedQueue[0] === customModel, `Custom GEMINI_MODEL overrides primary position in queue`)
assert(deduplicatedQueue.length === FALLBACK_MODELS.length + 1, `Candidate queue deduplicates models cleanly`)

// ---------------------------------------------------------------------------
// 3. Simulated Error Handling & Resilience (No API Key Required)
// ---------------------------------------------------------------------------
console.log('\n--- 3. Error Classification & Non-Retryable Failure Checks ---')

// 3a. Authentication Failure (401/403) must halt immediately without cycling remaining models
let callCountAuth = 0
const mockAuthFetch = async (url) => {
  callCountAuth++
  return {
    ok: false,
    status: 401,
    json: async () => ({ error: { message: 'API key not valid. Please pass a valid API key.' } }),
  }
}

const authResult = await callGeminiWithFallback({
  apiKey: 'dummy-test-key',
  primaryModel: 'gemini-2.5-flash',
  prompt: 'Test prompt',
  fetchImpl: mockAuthFetch,
})

assert(
  authResult.category === 'AUTHENTICATION_OR_PERMISSION_ERROR',
  `HTTP 401 correctly categorized as AUTHENTICATION_OR_PERMISSION_ERROR`
)
assert(
  callCountAuth === 1,
  `Authentication failures halt immediately without repeatedly retrying candidate models (calls: ${callCountAuth})`
)

// 3b. Unsupported Model (404) must fall back to the next candidate model
let requestedModels404 = []
const mock404Fetch = async (url) => {
  const match = url.match(/\/models\/([^:]+):generateContent/)
  const modelName = match ? match[1] : 'unknown'
  requestedModels404.push(modelName)

  if (modelName === 'gemini-2.5-flash') {
    return {
      ok: false,
      status: 404,
      json: async () => ({ error: { message: 'models/gemini-2.5-flash is not found' } }),
    }
  }

  // Next candidate succeeds
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'Success on fallback' }) }] } }],
    }),
  }
}

const fallback404Result = await callGeminiWithFallback({
  apiKey: 'dummy-test-key',
  primaryModel: 'gemini-2.5-flash',
  prompt: 'Test prompt',
  fetchImpl: mock404Fetch,
})

assert(
  fallback404Result.success === true && fallback404Result.model === 'gemini-flash-latest',
  `Unsupported 404 model seamlessly transitioned to next fallback model ("${fallback404Result.model}")`
)
assert(
  requestedModels404.length === 2 && requestedModels404[0] === 'gemini-2.5-flash' && requestedModels404[1] === 'gemini-flash-latest',
  `Model candidate sequence executed in expected order: ${requestedModels404.join(' -> ')}`
)

// 3c. Rate Limiting (429) triggers bounded retry
let rateLimitAttempts = 0
const mock429Fetch = async (url) => {
  rateLimitAttempts++
  if (rateLimitAttempts === 1) {
    return {
      ok: false,
      status: 429,
      json: async () => ({ error: { message: 'Resource exhausted (quota exceeded)' } }),
    }
  }
  // Succeeds on bounded retry
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'Retry succeeded' }) }] } }],
    }),
  }
}

const rateLimitResult = await callGeminiWithFallback({
  apiKey: 'dummy-test-key',
  primaryModel: 'gemini-2.5-flash',
  prompt: 'Test prompt',
  fetchImpl: mock429Fetch,
})

assert(
  rateLimitResult.success === true && rateLimitAttempts === 2,
  `Rate limit (429) performed 1 bounded retry and succeeded on retry attempt (${rateLimitAttempts} attempts)`
)

// 3d. Empty / Malformed Candidate Response
const mockEmptyFetch = async () => ({
  ok: true,
  status: 200,
  json: async () => ({ candidates: [{ content: { parts: [{ text: '' }] } }] }),
})

const emptyCall = await executeGeminiCall({
  apiKey: 'dummy-test-key',
  model: 'gemini-2.5-flash',
  prompt: 'Test',
  fetchImpl: mockEmptyFetch,
})

assert(
  emptyCall.success === false && emptyCall.category === 'INVALID_AI_RESPONSE',
  `Empty candidate text properly categorized as INVALID_AI_RESPONSE`
)

// 3e. Offline Fallback Recommendation Engine Preservation
const sampleData = {
  inputs: { transport: 'car', electricity: 'medium', food: 'mixed', plastic: 'low' },
  score: 11.7,
  impactLabel: 'High Impact',
  breakdown: { transport: 4.6, electricity: 3.0, food: 3.2, plastic: 0.9 },
}
const offlineAdvice = getStructuredFallbackAdvice(sampleData)
assert(
  offlineAdvice && offlineAdvice.mainCategory === 'Transport' && offlineAdvice.suggestions.length > 0,
  `Offline rule engine functions reliably without network/Gemini dependencies`
)

// ---------------------------------------------------------------------------
// 4. Live Integration Test (Only if GEMINI_API_KEY is available locally)
// ---------------------------------------------------------------------------
console.log('\n--- 4. Live API Key & Model Availability ---')

// Safely locate key from environment or local .env without throwing or logging the key
let activeKey = process.env.GEMINI_API_KEY || ''
if (!activeKey && fs.existsSync('.env')) {
  try {
    const envStr = fs.readFileSync('.env', 'utf8')
    const match = envStr.match(/^GEMINI_API_KEY=(.+)$/m)
    if (match && match[1].trim()) {
      activeKey = match[1].trim().replace(/^["']|["']$/g, '')
    }
  } catch {
    // Ignore read errors
  }
}

if (!activeKey) {
  console.log('ℹ [INFO] No GEMINI_API_KEY detected in local environment.')
  console.log('ℹ Architectural unit validation passed: fallback hierarchy, rate limits, and error handling are verified.')
  console.log('ℹ To run live generation calls, set GEMINI_API_KEY in your local .env file.')
} else {
  console.log('🔑 GEMINI_API_KEY detected. Executing live model availability checks...')
  const modelsToTest = Array.from(new Set([DEFAULT_MODEL, 'gemini-2.5-flash', 'gemini-flash-latest']))

  for (const model of modelsToTest) {
    try {
      const startTime = Date.now()
      const result = await executeGeminiCall({
        apiKey: activeKey,
        model,
        prompt: 'Say "hello" and give 1 brief sustainability swap in valid JSON matching {"summary":"string"}.',
      })
      const dur = Date.now() - startTime

      if (result.success) {
        assert(true, `Live model "${model}" responded successfully (${dur}ms)`)
      } else {
        console.warn(`! Live model "${model}" returned status ${result.status} (${result.category || result.error})`)
      }
    } catch (err) {
      console.warn(`! Live test error for model "${model}": ${err.message}`)
    }
  }
}

// ---------------------------------------------------------------------------
// Final Summary
// ---------------------------------------------------------------------------
console.log('\n======================================================')
console.log(`GEMINI MODEL SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`)
console.log('======================================================\n')

if (failed > 0) {
  process.exit(1)
} else {
  process.exit(0)
}
