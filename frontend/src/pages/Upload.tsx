import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Camera, CheckCircle2, FileImage, ImagePlus, Info, RefreshCw, Sparkles, Upload as UploadIcon } from 'lucide-react'
import Tiko from '../components/Tiko'
import { PageTitle, TikoSays } from '../components/ui'
import { api, type Sample } from '../lib/api'
import { useApp } from '../lib/app'

const MAX = 8 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png']

export default function Upload() {
  const { language, aiAvailable } = useApp()
  const nav = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const submitting = useRef(false)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [samples, setSamples] = useState<Sample[]>([])
  const [sample, setSample] = useState<Sample | null>(null)
  const [aiOnSample, setAiOnSample] = useState(false)

  useEffect(() => { api.samples().then(setSamples).catch(() => setSamples([])) }, [])
  useEffect(() => () => { if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview) }, [preview])

  const pick = (f: File | undefined) => {
    setError(null)
    if (!f) return
    if (!TYPES.includes(f.type)) return setError('Please choose a JPG, JPEG or PNG photo.')
    if (f.size > MAX) return setError('That photo is over 8 MB — try a smaller one.')
    setSample(null)
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  const chooseSample = (s: Sample) => {
    setError(null); setFile(null); setSample(s); setPreview(s.image)
  }

  const clearSelection = () => {
    setFile(null); setSample(null); setPreview(null); setError(null)
    if (input.current) input.current.value = ''
  }

  const submit = async () => {
    if (submitting.current || busy) return
    submitting.current = true
    setBusy(true); setError(null)
    try {
      const job = await api.analyse({ file: file ?? undefined, sampleId: sample?.id, language, useAi: !!sample && aiOnSample })
      nav(`/app/analyse/${job.job_id}`)
    } catch (e) {
      setError((e as Error).message); setBusy(false); submitting.current = false
    }
  }

  const canSubmit = !!(file || sample) && !busy && !(file && aiAvailable === false)

  return (
    <div>
      <PageTitle
        kicker="Maths Crime Scene" mood="analysing" icon={<Camera size={26} />}
        title="Open a new investigation"
        sub="Hand TIKO the evidence: a photo of the question and your handwritten steps. Every line is examined with SymPy, and the first broken step is marked as the scene of the crime."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT: DROPZONE + PREVIEW + ANALYSE CTA */}
        <div className="lg:col-span-7 space-y-5">
          <div
            onDragOver={e => { e.preventDefault(); setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]) }}
            className={`card relative overflow-hidden border-2 border-dashed transition-all ${
              drag
                ? 'border-[var(--brand-primary)] bg-violet-50/80 ring-4 ring-[var(--focus-ring)]'
                : preview
                  ? 'border-strong bg-surface'
                  : 'border-strong bg-surface hover:border-[var(--brand-primary)]'
            }`}
          >
            {preview ? (
              <div className="p-5 sm:p-6">
                <div className="rounded-2xl border border-subtle bg-surface-2 p-3">
                  <img src={preview} alt="Your notebook preview" className="mx-auto max-h-[440px] rounded-xl object-contain shadow-sm" />
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="chip bg-violet-50 text-violet-700 border border-violet-100 truncate max-w-[260px]">
                      <FileImage size={13} /> {file ? file.name : `Sample: ${sample?.title}`}
                    </span>
                    {file && <span className="text-xs font-bold text-muted">{(file.size / (1024 * 1024)).toFixed(2)} MB</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" className="btn-ghost !py-2 !px-3.5 text-sm" onClick={() => input.current?.click()}>
                      <RefreshCw size={15} /> Replace
                    </button>
                    <button type="button" className="btn-soft !py-2 !px-3.5 text-sm" onClick={clearSelection}>
                      Clear
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="flex w-full flex-col items-center gap-3 px-6 py-14 text-center cursor-pointer"
              >
                <div className="rounded-full bg-violet-50 p-4 border border-violet-100">
                  <Tiko mood={drag ? 'analysing' : 'idle'} size={132} />
                </div>
                <div className="font-display text-xl sm:text-2xl font-bold text-ink">
                  {drag ? 'Drop your notebook photo here' : 'Drag & drop your notebook photo'}
                </div>
                <p className="max-w-md text-sm font-semibold text-muted">
                  or click to browse from your device or camera
                </p>
                <div className="flex flex-wrap justify-center gap-2 mt-1">
                  <span className="chip bg-paper border border-slate-border text-secondary">JPG / JPEG / PNG</span>
                  <span className="chip bg-paper border border-slate-border text-secondary">Up to 8 MB</span>
                </div>
                <span className="btn-primary mt-3 px-6">
                  <ImagePlus size={18} /> Choose Notebook Image
                </span>
              </button>
            )}
            <input
              ref={input}
              type="file"
              accept="image/jpeg,image/png"
              capture="environment"
              className="hidden"
              onChange={e => pick(e.target.files?.[0])}
            />
          </div>

          {error && (
            <TikoSays mood="confused" size={84}>
              <span className="text-coral-600">{error}</span>
            </TikoSays>
          )}

          {file && aiAvailable === false && (
            <div className="card flex gap-3 border-sun-400 bg-sun-50 p-4 text-sm font-semibold text-secondary">
              <Info className="shrink-0 text-[var(--warning-text)] mt-0.5" size={20} />
              <span>
                Reading your own handwriting needs a Gemini API key (set <code>GEMINI_API_KEY</code> in <code>backend/.env</code>). Meanwhile you can test any sample notebook on the right.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <button disabled={!canSubmit} onClick={submit} className="btn-primary px-7 py-3.5 text-base">
              {busy ? 'Sending to TIKO…' : <><Sparkles size={19} /> Analyse My Solution</>}
            </button>
            {sample && aiAvailable && (
              <label className="flex items-center gap-2 text-sm font-bold text-secondary cursor-pointer">
                <input type="checkbox" checked={aiOnSample} onChange={e => setAiOnSample(e.target.checked)} className="accent-violet-600 h-4 w-4 rounded" />
                Read this sample with Gemini (instead of answer key)
              </label>
            )}
          </div>

          <div className="card p-5">
            <div className="flex items-center gap-2 font-bold text-ink">
              <Camera size={18} className="text-violet-600" /> Tips for accurate handwriting detection
            </div>
            <ul className="mt-3 grid gap-2 text-sm font-semibold text-secondary sm:grid-cols-2">
              <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-mint-500 shrink-0" /> Include both the question and all working steps</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-mint-500 shrink-0" /> Write one mathematical step per line</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-mint-500 shrink-0" /> Use bright, even lighting without harsh shadows</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-mint-500 shrink-0" /> Hold your phone parallel above the page</li>
            </ul>
          </div>
        </div>

        {/* RIGHT: TIKO GUIDANCE + SAMPLE NOTEBOOKS */}
        <div className="lg:col-span-5 space-y-5">
          <div className="card tint-violet p-5">
            <div className="flex items-center gap-3.5">
              <Tiko mood="explaining" size={74} />
              <div>
                <div className="font-bold text-ink">TIKO checks every line fairly</div>
                <p className="text-xs sm:text-sm font-semibold text-secondary mt-0.5">
                  Even if your final answer is wrong, you’ll see which earlier steps were right — and the exact step that slipped.
                </p>
              </div>
            </div>
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-ink">Try a sample notebook</h2>
              <span className="chip bg-sky-50 text-sky-600 border border-sky-100">Instant test</span>
            </div>
            <p className="mt-1.5 text-xs sm:text-sm font-semibold text-muted">
              Handwritten-style practice pages. SymPy verification and adaptive tutoring run live{aiAvailable ? ' (toggle “Read with Gemini” to test OCR too)' : ''}.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-2.5">
              {samples.map(s => {
                const selected = sample?.id === s.id
                return (
                  <motion.button
                    key={s.id}
                    type="button"
                    whileHover={{ x: 2 }}
                    onClick={() => chooseSample(s)}
                    className={`flex items-center gap-3 rounded-2xl border p-2.5 text-left transition cursor-pointer ${
                      selected
                        ? 'border-violet-500 bg-violet-50/70 ring-2 ring-violet-200'
                        : 'border-slate-border bg-white hover:border-violet-300'
                    }`}
                  >
                    <img src={s.image} alt="" className="h-16 w-14 shrink-0 rounded-xl object-cover object-top border border-slate-border" />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm text-ink truncate">{s.title}</div>
                      <div className="text-xs font-semibold text-muted line-clamp-2 mt-0.5">{s.description}</div>
                    </div>
                    <span className="chip shrink-0 bg-paper border border-slate-border text-violet-700">{s.tag}</span>
                  </motion.button>
                )
              })}
              {samples.length === 0 && <div className="h-44 rounded-2xl shimmer" />}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold text-muted px-2">
            <UploadIcon size={14} /> Uploaded notebook images stay private to your student account.
          </div>
        </div>
      </div>
    </div>
  )
}
