import { motion } from 'framer-motion'

export default function WeeklyChart({ data }: { data: { day: string; questions: number; corrected: number }[] }) {
  const max = Math.max(2, ...data.map(d => d.questions))
  return (
    <div className="mt-4">
      <div className="flex h-40 items-end gap-2 sm:gap-4 rounded-2xl bg-paper/70 px-3 pt-4 pb-2 border border-slate-border/60" role="img" aria-label="Questions and corrections per day this week">
        {data.map((d, i) => {
          const isToday = i === data.length - 1
          return (
            <div key={i} className="flex flex-1 flex-col items-center gap-1.5 group">
              <div className="relative flex h-28 w-full items-end justify-center gap-1">
                <motion.div
                  className="w-1/2 max-w-5 rounded-t-lg bg-gradient-to-t from-violet-600 to-sky-400 transition-opacity group-hover:opacity-90"
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.max(d.questions ? 10 : 0, (d.questions / max) * 100)}%` }}
                  transition={{ delay: i * 0.05, duration: 0.5 }}
                  title={`${d.questions} question${d.questions === 1 ? '' : 's'}`}
                />
                <motion.div
                  className="w-1/2 max-w-5 rounded-t-lg bg-mint-500 transition-opacity group-hover:opacity-90"
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.max(d.corrected ? 10 : 0, (d.corrected / max) * 100)}%` }}
                  transition={{ delay: i * 0.05 + 0.08, duration: 0.5 }}
                  title={`${d.corrected} corrected`}
                />
              </div>
              <span className={`text-xs font-bold tabular ${isToday ? 'text-violet-700 bg-violet-100 px-2 py-0.5 rounded-full' : 'text-muted'}`}>
                {d.day}
              </span>
            </div>
          )
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-5 text-xs font-bold text-secondary">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-gradient-to-r from-violet-600 to-sky-400" /> Questions attempted</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-mint-500" /> Mistakes corrected by you</span>
      </div>
    </div>
  )
}
