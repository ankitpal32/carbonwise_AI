import { useState, useEffect, useRef } from 'react'
import GlassCard from '../common/GlassCard'
import { IconRobot, IconSparkles, IconClose, IconTarget, IconArrowRight, IconShieldCheck, MapPin } from '../common/Icons'
import { fetchCoachAdvice } from '../../utils/geminiService'
import { getImpactLevel } from '../../data/carbonData'

const SUGGESTED_QUESTIONS = [
  'What is contributing most to my footprint?',
  'How can I reduce my electricity emissions?',
  'How can I make my daily commute more sustainable?',
  'What changes should I prioritise this week?',
]

export default function AICoachPanel({ open, onClose, entry, weather, airQuality, locationInfo, goal, streak, history = [] }) {
  const [loading, setLoading] = useState(false)
  const [advice, setAdvice] = useState(null)
  const [isOffline, setIsOffline] = useState(false)
  const [error, setError] = useState('')
  const [customQuestion, setCustomQuestion] = useState('')
  const dialogRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    if (open) {
      setAdvice(null)
      setError('')
      setIsOffline(false)
      setCustomQuestion('')
      dialogRef.current?.focus()

      const handleEscape = (e) => {
        if (e.key === 'Escape') {
          onClose()
        }
      }
      window.addEventListener('keydown', handleEscape)
      return () => window.removeEventListener('keydown', handleEscape)
    }
  }, [open, onClose])

  if (!open || !entry) return null

  const impactLevel = getImpactLevel(entry.score)
  const impactLabel = impactLevel.label

  const handleGetAdvice = async (overrideQuestion = null) => {
    if (loading) return
    setLoading(true)
    setError('')
    try {
      const q = typeof overrideQuestion === 'string' ? overrideQuestion : customQuestion
      const trimmedQuery = q ? q.trim().slice(0, 300) : undefined

      const result = await fetchCoachAdvice({
        inputs: entry.inputs,
        score: entry.score,
        breakdown: entry.breakdown,
        impactLabel,
        weather,
        airQuality,
        locationInfo,
        goal,
        streak,
        history,
        userQuery: trimmedQuery,
      })
      setAdvice(result.advice)
      setIsOffline(result.isOffline)
    } catch {
      setError('Coaching service temporarily unavailable. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (customQuestion.trim() && !loading) {
        handleGetAdvice()
      }
    }
  }

  const handleSuggestedClick = (q) => {
    if (loading) return
    setCustomQuestion(q)
    handleGetAdvice(q)
  }

  const isStructured = advice && typeof advice === 'object' && advice.summary

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-carbon-950/75 p-4 backdrop-blur-sm animate-rise"
      onClick={onClose}
      role="presentation"
    >
      <GlassCard
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="AI Sustainability Coach"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg p-6 sm:p-7 shadow-glow-moss max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-lichen-500/15 text-lichen-400 ring-1 ring-lichen-500/25">
              <IconRobot className="w-5 h-5" />
            </span>
            <div>
              <p className="section-eyebrow">AI Sustainability Coach</p>
              <h3 className="font-display text-lg font-semibold text-bark-200">Personalized Eco Guidance</h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-bark-400 transition-colors hover:bg-white/[0.06] hover:text-bark-200"
            aria-label="Close AI Coach modal"
          >
            <IconClose className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 text-xs text-bark-300">
          <div className="flex items-center justify-between">
            <span className="font-medium text-bark-200">Today's Footprint:</span>
            <span className="font-mono font-semibold" style={{ color: impactLevel.color }}>
              {entry.score.toFixed(1)} kg CO₂e ({impactLabel})
            </span>
          </div>
          {locationInfo?.formattedName && (
            <div className="mt-1 flex items-center justify-between text-[11px] text-bark-400">
              <span>Regional Context:</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 text-moss-400 shrink-0" />
                <span>{locationInfo.formattedName}</span>
              </span>
            </div>
          )}
        </div>

        <div className="mt-5">
          {/* Custom Question Input Section */}
          <div className="mb-4 space-y-2">
            <label htmlFor="coach-custom-query" className="block text-xs font-medium text-bark-300">
              Ask a personalized sustainability question:
            </label>
            <div className="flex items-center gap-2">
              <input
                id="coach-custom-query"
                ref={inputRef}
                type="text"
                value={customQuestion}
                onChange={(e) => setCustomQuestion(e.target.value.slice(0, 300))}
                onKeyDown={handleKeyDown}
                placeholder="e.g. How can I reduce my electricity emissions?"
                disabled={loading}
                className="w-full rounded-xl border border-white/[0.1] bg-carbon-900/80 px-3.5 py-2.5 text-xs text-bark-100 placeholder:text-bark-500 focus:border-moss-400 focus:outline-none focus:ring-1 focus:ring-moss-400 disabled:opacity-50"
                maxLength={300}
                aria-label="Personalized sustainability question"
              />
              <button
                type="button"
                onClick={() => handleGetAdvice()}
                disabled={loading || !customQuestion.trim()}
                className="btn-primary shrink-0 px-4 py-2.5 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                aria-label="Send custom question"
              >
                Send
              </button>
            </div>
            {customQuestion.length > 0 && (
              <p className="text-right text-[10px] text-bark-400">
                {customQuestion.length}/300
              </p>
            )}

            {/* Suggested quick question pills */}
            {!advice && (
              <div className="pt-1">
                <p className="text-[11px] font-medium text-bark-400 mb-1.5">Example questions:</p>
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_QUESTIONS.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={loading}
                      onClick={() => handleSuggestedClick(q)}
                      className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-bark-300 transition-colors hover:border-moss-500/40 hover:bg-moss-500/[0.08] hover:text-bark-100 disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {!advice && !loading && (
            <div className="space-y-4 text-center border-t border-white/[0.06] pt-4">
              <p className="text-xs leading-relaxed text-bark-400">
                Or generate a comprehensive profile analysis based on all 4 lifestyle categories:
              </p>
              <button
                type="button"
                onClick={() => handleGetAdvice('')}
                className="btn-secondary w-full py-2.5 text-xs shadow-glow-moss"
              >
                <IconSparkles className="w-3.5 h-3.5 text-lichen-400" />
                Analyze My Full Habits Profile
              </button>
            </div>
          )}

          {loading && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] py-8 text-sm text-bark-300">
              <span className="h-3 w-3 animate-pulse-ring rounded-full bg-moss-400" />
              <p className="text-xs text-bark-400">Analyzing your habits & formulated guidance...</p>
            </div>
          )}

          {advice && !loading && (
            <div className="space-y-4">
              <div className="rounded-xl border border-moss-500/25 bg-moss-500/[0.07] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <IconShieldCheck className="w-4 h-4 text-moss-400" />
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-moss-400">
                      {isOffline ? 'Smart Action Plan' : 'Gemini AI Recommendation'}
                    </span>
                  </div>
                  <span className="chip text-[10px]">{isOffline ? 'Offline Rule Engine' : 'Live Gemini AI'}</span>
                </div>

                {isStructured ? (
                  <div className="space-y-3.5 text-bark-200">
                    <p className="text-sm leading-relaxed text-bark-100">{advice.summary}</p>

                    {Array.isArray(advice.suggestions) && advice.suggestions.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <p className="text-xs font-semibold uppercase tracking-wider text-lichen-400">Targeted Daily Swaps</p>
                        <ul className="space-y-1.5 text-xs leading-relaxed text-bark-300">
                          {advice.suggestions.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <IconArrowRight className="w-3.5 h-3.5 text-moss-400 mt-0.5 shrink-0" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {advice.challenge && (
                      <div className="mt-2 rounded-lg border border-moss-500/20 bg-carbon-900/60 p-3 text-xs">
                        <div className="flex items-center gap-1.5 font-medium text-moss-300">
                          <IconTarget className="w-3.5 h-3.5" />
                          <span>Recommended Mini-Challenge</span>
                        </div>
                        <p className="mt-1 text-bark-300">{advice.challenge}</p>
                      </div>
                    )}

                    {advice.encouragement && (
                      <p className="pt-1 text-xs italic text-bark-400">{advice.encouragement}</p>
                    )}
                  </div>
                ) : (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-bark-200">
                    {typeof advice === 'string' ? advice : JSON.stringify(advice)}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleGetAdvice(customQuestion)}
                className="btn-secondary w-full py-2.5 text-xs"
              >
                <IconSparkles className="w-3.5 h-3.5 text-lichen-400" />
                Regenerate Guidance
              </button>
            </div>
          )}

          {error && <p className="mt-3 text-center text-xs text-signal-bad">{error}</p>}
        </div>
      </GlassCard>
    </div>
  )
}
