import GlassCard from '../common/GlassCard'
import { IconCheck } from '../common/Icons'

export default function ChallengeCard({ challenge, completed, onToggle }) {
  const hasNumericSavings = typeof challenge.estimatedSavingsKg === 'number' && Number.isFinite(challenge.estimatedSavingsKg)

  return (
    <GlassCard
      className={`flex flex-col justify-between p-5 transition-all duration-300 ${
        completed ? 'border-moss-500/30 bg-moss-500/[0.05]' : ''
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="chip">{challenge.category}</span>
          <span className="font-mono text-xs font-semibold text-lichen-400 shrink-0">+{challenge.points} pts</span>
        </div>
        <h3 className="mt-3 font-display text-base font-semibold text-bark-200">{challenge.title}</h3>
        <p className="mt-1.5 text-sm text-bark-400">{challenge.description}</p>

        {/* Grounded Benchmark Savings Badge */}
        <div className="mt-3">
          <span className="inline-flex items-center rounded-md bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-bark-300 ring-1 ring-white/10">
            {hasNumericSavings ? (
              <>≈ Est. saving: <strong className="ml-1 font-mono text-moss-300">{challenge.estimatedSavingsKg.toFixed(1)} kg CO₂e</strong></>
            ) : (
              <span className="text-lichen-300">{challenge.savingsLabel || 'Ecological impact habit'}</span>
            )}
          </span>
        </div>
      </div>

      <button
        onClick={() => onToggle(challenge.id, challenge.points)}
        className={`mt-5 flex items-center justify-center gap-2 rounded-full py-2.5 text-sm font-semibold transition-all duration-200 ${
          completed
            ? 'bg-moss-500/15 text-moss-400 ring-1 ring-moss-500/30'
            : 'bg-white/[0.04] text-bark-200 ring-1 ring-white/10 hover:bg-white/[0.07]'
        }`}
      >
        {completed && <IconCheck className="w-4 h-4" />}
        {completed ? 'Completed' : 'Mark as Done'}
      </button>
    </GlassCard>
  )
}
