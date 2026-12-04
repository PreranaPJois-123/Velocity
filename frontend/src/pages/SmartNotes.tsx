import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft, ArrowRight, BookOpenText, Brain, CheckCircle2, ChevronDown, Eye, EyeOff, FileText, FileUp,
  Layers, ListChecks, Loader2, MessageCircle, RefreshCw, RotateCcw, ScanText, Send, Shuffle, Sigma,
  Sparkles, Trash2, UploadCloud, X, XCircle,
} from 'lucide-react'
import { api, ApiError, type NoteDoc, type NoteDocSummary, type NotesContent, type NotesList } from '../lib/api'
import { MathText, Progress, Reveal, SectionHead, StatePanel, TikoSays } from '../components/ui'
import Tiko from '../components/Tiko'

/** Prose from the AI: render x^2 / (a+b)^(n) as superscripts, leave everything else untouched. */
function rt(text: string): ReactNode {
  const parts: ReactNode[] = []
  const re = /\^(\([^)]{1,12}\)|-?[0-9a-z]{1,3})/gi
  let last = 0
  let k = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    parts.push(text.slice(last, m.index))
    parts.push(<sup key={k++} className="text-[0.7em]">{m[1].replace(/^\(|\)$/g, '')}</sup>)
    last = m.index + m[0].length
  }
  parts.push(text.slice(last))
  return parts.length === 1 ? text : <span>{parts}</span>
}

const fmtSize = (b: number) => b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`
const fmtDate = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

const SUBJECT_TINT: Record<string, string> = {
  mathematics: 'from-[var(--brand-fill)] to-[var(--interactive-fill)]',
  science: 'from-mint-600 to-[var(--interactive-fill)]',
  'social science': 'from-[var(--warning-text)] to-[var(--error-fill)]',
  english: 'from-[var(--error-fill)] to-[var(--brand-fill)]',
}
const tintFor = (s: string | null) => SUBJECT_TINT[(s ?? '').toLowerCase()] ?? 'from-[var(--brand-fill)] to-[var(--brand-secondary)]'

// =====================================================================
// Library + upload
// =====================================================================

export function NotesHome() {
  const nav = useNavigate()
  const [list, setList] = useState<NotesList | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const load = useCallback(() => { api.notes().then(setList).catch(e => setErr(e.message)) }, [])
  useEffect(load, [load])
  useEffect(() => {   // keep cards fresh while something is processing
    if (!list?.documents.some(d => d.status === 'processing')) return
    const t = window.setTimeout(load, 2500)
    return () => clearTimeout(t)
  }, [list, load])

  const remove = async (d: NoteDocSummary) => {
    if (!window.confirm(`Delete “${d.title}” and its notes?`)) return
    await api.noteDelete(d.id).catch(() => undefined)
    load()
  }

  if (err) return <StatePanel mood="confused" title="TIKO couldn’t open Smart Notes">{err}</StatePanel>

  return (
    <div className="space-y-8">
      {/* hero */}
      <section className="surface-hero px-6 py-8 sm:px-10 sm:py-10">
        <div className="orb right-10 top-10 h-48 w-48 bg-sky-300/30" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <span className="chip bg-white/15 text-white ring-1 ring-white/25"><Sparkles size={13} /> Smart Notes</span>
            <h1 className="mt-4 text-3xl sm:text-[2.6rem] font-extrabold leading-[1.08]">
              Turn any chapter PDF into<br className="hidden sm:block" /> <span className="text-sun-300">notes you’ll actually revise.</span>
            </h1>
            <p className="mt-4 max-w-xl text-[15px] font-semibold text-white/80 leading-relaxed">
              Upload your school notes, textbook chapter or worksheet. TIKO reads the real text and builds a simple summary,
              formula sheet, important questions, a quiz and flashcards, all taken from your document.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {[['Summary', BookOpenText], ['Formulas', Sigma], ['Quiz', ListChecks], ['Flashcards', Layers], ['Ask TIKO', MessageCircle]].map(([l, I]) => {
                const Icon = I as typeof Sigma
                return <span key={l as string} className="chip bg-white/12 text-white/90 ring-1 ring-white/20"><Icon size={13} /> {l as string}</span>
              })}
            </div>
          </div>
          <div className="hidden lg:flex justify-center"><Tiko mood="analysing" size={210} orbit /></div>
        </div>
      </section>

      <Uploader info={list} onUploaded={d => nav(`/app/notes/${d.id}`)} />

      {/* library */}
      <section>
        <SectionHead icon={<FileText size={18} />} tint="bg-mint-100 text-mint-700" title="Your documents"
          sub={list ? `${list.documents.length} saved to your account` : 'Loading…'} />
        {!list ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map(i => <div key={i} className="h-40 rounded-[1.6rem] shimmer" />)}</div>
        ) : list.documents.length === 0 ? (
          <div className="card flex flex-col items-center px-6 py-10 text-center">
            <Tiko mood="encouraging" size={120} />
            <div className="mt-3 text-lg font-bold">Your library is empty</div>
            <p className="mt-1 max-w-md text-sm font-semibold text-muted">Upload your first PDF above. Every document and its notes are saved here, so you can come back to revise anytime.</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {list.documents.map((d, i) => (
              <Reveal key={d.id} i={i}>
                <div className="card-interactive group relative h-full overflow-hidden p-5">
                  <div className={`absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r ${tintFor(d.subject)}`} />
                  <Link to={`/app/notes/${d.id}`} className="block">
                    <div className="flex items-start gap-3">
                      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white ${tintFor(d.subject)}`}><FileText size={20} /></span>
                      <div className="min-w-0">
                        <div className="truncate font-display font-bold text-ink">{d.title}</div>
                        <div className="truncate text-xs font-semibold text-muted">{d.filename}</div>
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      <DocStatus d={d} />
                      {d.subject && <span className="chip bg-paper text-secondary border border-slate-border">{d.subject}</span>}
                      <span className="chip bg-paper text-muted border border-slate-border">{d.pages} page{d.pages === 1 ? '' : 's'}</span>
                    </div>
                    {d.counts && (
                      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                        {([['Concepts', d.counts.concepts], ['Quiz', d.counts.mcqs], ['Cards', d.counts.flashcards]] as const).map(([l, v]) => (
                          <div key={l} className="rounded-xl bg-paper py-2"><div className="font-display font-extrabold tabular">{v}</div><div className="text-[10px] font-bold uppercase tracking-wide text-muted">{l}</div></div>
                        ))}
                      </div>
                    )}
                    <div className="mt-4 text-xs font-semibold text-muted">Uploaded {fmtDate(d.created)} · {fmtSize(d.size)}</div>
                  </Link>
                  <button onClick={() => remove(d)} aria-label={`Delete ${d.title}`}
                    className="absolute right-3 top-4 rounded-xl p-2 text-muted opacity-0 transition hover:bg-coral-50 hover:text-coral-600 group-hover:opacity-100 focus:opacity-100 cursor-pointer">
                    <Trash2 size={16} />
                  </button>
                </div>
              </Reveal>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function DocStatus({ d }: { d: NoteDocSummary }) {
  if (d.status === 'ready') return <span className="chip bg-mint-50 text-mint-700 border border-mint-100"><CheckCircle2 size={12} /> Notes ready</span>
  if (d.status === 'failed') return <span className="chip bg-coral-50 text-coral-600 border border-coral-100"><XCircle size={12} /> Needs attention</span>
  return <span className="chip bg-violet-50 text-violet-700 border border-violet-100"><Loader2 size={12} className="animate-spin" /> Analysing</span>
}

function Uploader({ info, onUploaded }: { info: NotesList | null; onUploaded: (d: NoteDoc) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const [pct, setPct] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const maxMb = info?.max_mb ?? 15

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const pick = (f: File | undefined | null) => {
    setError(null)
    if (!f) return
    if (!(f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))) { setError('That isn’t a PDF. Smart Notes reads .pdf files.'); return }
    if (f.size > maxMb * 1024 * 1024) { setError(`That PDF is ${fmtSize(f.size)}. The limit is ${maxMb} MB: try uploading one chapter.`); return }
    if (f.size === 0) { setError('That file is empty.'); return }
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }
  const clear = () => { setFile(null); setPreview(null); setPct(null); setError(null); if (input.current) input.current.value = '' }
  const send = async () => {
    if (!file) return
    setError(null); setPct(0)
    try { onUploaded(await api.noteUpload(file, setPct)) } catch (e) { setError(e instanceof ApiError ? e.message : 'Upload failed.'); setPct(null) }
  }
  const uploading = pct !== null

  return (
    <section className="card relative overflow-hidden p-5 sm:p-7">
      <div className="orb -left-20 -top-24 h-56 w-56 bg-mint-200/40" />
      <div className="relative grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <SectionHead icon={<FileUp size={18} />} tint="bg-violet-100 text-violet-700" title="Upload a study PDF" sub="One PDF at a time · it’s saved to your account" />
          {!file ? (
            <motion.div
              onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
              onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]) }}
              onClick={() => input.current?.click()} role="button" tabIndex={0}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') input.current?.click() }}
              animate={{ scale: drag ? 1.015 : 1 }}
              className={`relative flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-12 text-center transition ${drag ? 'border-violet-500 bg-violet-50' : 'border-violet-200 bg-gradient-to-br from-violet-50/60 via-white to-sky-50/60 hover:border-violet-400'}`}
            >
              <motion.span animate={{ y: drag ? -6 : 0 }} className="grid h-16 w-16 place-items-center rounded-3xl bg-gradient-to-br from-violet-600 to-sky-500 text-white shadow-[var(--shadow-glow)]">
                <UploadCloud size={30} />
              </motion.span>
              <div className="mt-4 font-display text-lg font-bold">{drag ? 'Drop it — TIKO is ready!' : 'Drag & drop your PDF here'}</div>
              <div className="mt-1 text-sm font-semibold text-muted">or <span className="text-violet-700 underline underline-offset-2">browse files</span></div>
              <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" onChange={e => pick(e.target.files?.[0])} />
            </motion.div>
          ) : (
            <div className="rounded-3xl border border-slate-border bg-paper/70 p-4">
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-coral-100 text-coral-600"><FileText size={22} /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{file.name}</div>
                  <div className="text-xs font-semibold text-muted">{fmtSize(file.size)} · PDF</div>
                </div>
                {!uploading && <button onClick={clear} className="rounded-xl p-2 text-muted hover:bg-white hover:text-ink cursor-pointer" aria-label="Remove file"><X size={18} /></button>}
              </div>
              {preview && <iframe loading="lazy" src={`${preview}#toolbar=0&view=FitH`} title="PDF preview" className="mt-4 h-64 w-full rounded-2xl border border-subtle bg-surface" />}
              {uploading && (
                <div className="mt-4">
                  <div className="mb-1.5 flex justify-between text-xs font-bold text-secondary"><span>{pct < 100 ? 'Uploading…' : 'Uploaded, starting analysis…'}</span><span className="tabular">{pct}%</span></div>
                  <Progress value={pct} tint="bg-gradient-to-r from-mint-400 to-sky-500" />
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={send} disabled={uploading} className="btn-primary">
                  {uploading ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />} Upload & analyse
                </button>
                {!uploading && <button onClick={clear} className="btn-ghost">Choose another</button>}
              </div>
            </div>
          )}
          <AnimatePresence>
            {error && (
              <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="mt-3 rounded-2xl border border-coral-100 bg-coral-50 px-4 py-3 text-sm font-bold text-coral-600">{error}</motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex flex-col justify-between gap-5 rounded-3xl tint-violet p-5">
          <TikoSays mood={file ? 'thinking' : 'explaining'} size={86}>
            {file ? 'Nice! Press “Upload & analyse” and I’ll read every page.' : 'Give me a chapter and I’ll turn it into revision notes, using only what your PDF says.'}
          </TikoSays>
          <ul className="space-y-2 text-sm font-semibold text-secondary">
            <li className="flex gap-2"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-mint-600" /> PDF files up to {maxMb} MB and {info?.max_pages ?? 150} pages</li>
            <li className="flex gap-2"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-mint-600" /> Typed or digital PDFs: text is extracted exactly</li>
            <li className="flex gap-2"><ScanText size={17} className="mt-0.5 shrink-0 text-sky-600" /> Scanned pages are read with AI {info && !info.ai_available && <span className="text-coral-600">(unavailable on this server)</span>}</li>
            <li className="flex gap-2"><Brain size={17} className="mt-0.5 shrink-0 text-violet-600" /> Notes come only from your document, never made up</li>
          </ul>
          {info && !info.ai_available && (
            <div className="rounded-2xl bg-sun-50 border border-sun-200 px-3 py-2 text-xs font-bold text-secondary">
              Velocity’s AI isn’t configured on this server, so TIKO can extract text but can’t write notes yet.
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

// =====================================================================
// Document workspace
// =====================================================================

type Tab = 'overview' | 'summary' | 'concepts' | 'formulas' | 'questions' | 'quiz' | 'flashcards' | 'ask'
const TABS: { id: Tab; label: string; icon: typeof Sigma }[] = [
  { id: 'overview', label: 'Overview', icon: Sparkles },
  { id: 'summary', label: 'Summary', icon: BookOpenText },
  { id: 'concepts', label: 'Concepts', icon: Brain },
  { id: 'formulas', label: 'Formulas', icon: Sigma },
  { id: 'questions', label: 'Important Qs', icon: ListChecks },
  { id: 'quiz', label: 'Quiz', icon: CheckCircle2 },
  { id: 'flashcards', label: 'Flashcards', icon: Layers },
  { id: 'ask', label: 'Ask TIKO', icon: MessageCircle },
]

export function NoteWorkspace() {
  const { docId = '' } = useParams()
  const nav = useNavigate()
  const [doc, setDoc] = useState<NoteDoc | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('overview')
  const [showPdf, setShowPdf] = useState(true)

  useEffect(() => {
    let alive = true
    let t: number
    const tick = () => api.note(docId).then(d => {
      if (!alive) return
      setDoc(d)
      if (d.status === 'processing') t = window.setTimeout(tick, 1500)
    }).catch(e => alive && setErr(e.message))
    tick()
    return () => { alive = false; clearTimeout(t) }
  }, [docId])

  const retry = async () => {
    try {
      const d = await api.noteRetry(docId)
      setDoc(d)
      const poll = () => api.note(docId).then(x => { setDoc(x); if (x.status === 'processing') window.setTimeout(poll, 1500) })
      window.setTimeout(poll, 1500)
    } catch (e) { setErr((e as Error).message) }
  }
  const remove = async () => {
    if (!window.confirm('Delete this document and its notes?')) return
    await api.noteDelete(docId).catch(() => undefined)
    nav('/app/notes')
  }

  if (err) return <StatePanel mood="confused" title="TIKO couldn’t open this document" action={<Link to="/app/notes" className="btn-primary">Back to Smart Notes</Link>}>{err}</StatePanel>
  if (!doc) return <div className="space-y-4"><div className="h-32 rounded-[2rem] shimmer" /><div className="h-96 rounded-[1.6rem] shimmer" /></div>

  const back = <Link to="/app/notes" className="inline-flex items-center gap-1.5 text-sm font-bold text-muted hover:text-violet-700"><ArrowLeft size={16} /> All documents</Link>

  if (doc.status === 'processing') return <div className="space-y-5">{back}<Processing doc={doc} /></div>
  if (doc.status === 'failed' || !doc.notes) {
    return (
      <div className="space-y-5">
        {back}
        <StatePanel mood="confused" title="TIKO couldn’t finish these notes"
          action={<><button onClick={retry} className="btn-primary"><RefreshCw size={17} /> Try again</button><button onClick={remove} className="btn-ghost"><Trash2 size={16} /> Delete</button></>}>
          <div className="font-bold text-secondary">{doc.filename}</div>
          <div className="mt-2">{doc.error ?? 'Unknown problem.'}</div>
        </StatePanel>
      </div>
    )
  }

  const n = doc.notes
  return (
    <div className="space-y-5">
      {back}
      {/* header */}
      <section className="surface-hero px-6 py-6 sm:px-8">
        <div className="relative flex flex-wrap items-center gap-5">
          <div className="w-full min-w-0 sm:w-auto sm:flex-1">
            <div className="flex flex-wrap gap-1.5">
              <span className="chip bg-white/15 ring-1 ring-white/25">{n.subject}</span>
              {n.tags.slice(0, 4).map(t => <span key={t} className="chip bg-white/10 text-white/85">{t}</span>)}
            </div>
            <h1 className="mt-3 text-2xl sm:text-[2rem] font-extrabold leading-tight">{n.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-white/75">
              <span className="flex items-center gap-1.5"><FileText size={14} /> {doc.filename}</span>
              <span>{doc.pages} pages</span>
              <span className="flex items-center gap-1.5">{doc.text_source === 'ocr' ? <><ScanText size={14} /> Scanned, read with AI</> : <><CheckCircle2 size={14} /> Text extracted from PDF</>}</span>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setShowPdf(s => !s)} className="btn bg-white/15 text-white ring-1 ring-white/25 hover:bg-white/25 !py-2.5 !px-4 text-sm hidden xl:inline-flex">
              {showPdf ? <EyeOff size={16} /> : <Eye size={16} />} {showPdf ? 'Hide PDF' : 'Show PDF'}
            </button>
            <a href={doc.file_url} target="_blank" rel="noreferrer" className="btn bg-white/15 text-white ring-1 ring-white/25 hover:bg-white/25 !py-2.5 !px-4 text-sm xl:hidden"><Eye size={16} /> Open PDF</a>
            <button onClick={remove} className="btn bg-white/10 text-white ring-1 ring-white/20 hover:bg-coral-500/80 !py-2.5 !px-3" aria-label="Delete document"><Trash2 size={16} /></button>
          </div>
        </div>
      </section>
      {doc.truncated && (
        <div className="rounded-2xl border border-sun-200 bg-sun-50 px-4 py-3 text-sm font-bold text-secondary">
          This document is long, so the notes cover its first part. Upload single chapters for complete notes.
        </div>
      )}

      {/* tabs */}
      <div className="sticky top-[57px] z-20 -mx-1 overflow-x-auto scroll-thin px-1 py-1">
        <div className="glass inline-flex min-w-full gap-1 rounded-2xl p-1.5 sm:min-w-0">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`relative flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold transition cursor-pointer ${tab === t.id ? 'text-white' : 'text-secondary hover:text-ink'}`}>
              {tab === t.id && <motion.span layoutId="notes-tab" className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 shadow-md" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <t.icon size={15} className="relative" /><span className="relative">{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className={`grid gap-6 ${showPdf ? 'xl:grid-cols-[minmax(0,1fr)_26rem]' : ''}`}>
        <AnimatePresence mode="wait">
          <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22 }} className="min-w-0">
            {tab === 'overview' && <Overview n={n} go={setTab} />}
            {tab === 'summary' && <Summary n={n} />}
            {tab === 'concepts' && <Concepts n={n} />}
            {tab === 'formulas' && <Formulas n={n} />}
            {tab === 'questions' && <Questions n={n} />}
            {tab === 'quiz' && <Quiz n={n} />}
            {tab === 'flashcards' && <Flashcards n={n} />}
            {tab === 'ask' && <AskTiko doc={doc} onHistory={h => setDoc(d => d && { ...d, history: h })} />}
          </motion.div>
        </AnimatePresence>
        {showPdf && (
          <aside className="hidden xl:block">
            <div className="card sticky top-[124px] overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-border px-4 py-3 text-sm font-bold">
                <span className="flex items-center gap-2"><FileText size={15} className="text-coral-500" /> Original document</span>
                <a href={doc.file_url} target="_blank" rel="noreferrer" className="text-xs font-bold text-violet-700 hover:underline">Open ↗</a>
              </div>
              <iframe loading="lazy" src={`${doc.file_url}#view=FitH`} title="Original PDF" className="h-[calc(100vh-200px)] min-h-[420px] w-full bg-canvas" />
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}

function Processing({ doc }: { doc: NoteDoc }) {
  const steps = [
    { key: 'extract', label: 'Extracting the text from every page', icon: FileText },
    ...(doc.stage === 'ocr' ? [{ key: 'ocr', label: 'Reading scanned pages with AI', icon: ScanText }] : []),
    { key: 'analyse', label: 'Writing your notes, quiz and flashcards', icon: Sparkles },
  ]
  const at = Math.max(0, steps.findIndex(s => s.key === doc.stage))
  return (
    <div className="card relative mx-auto max-w-2xl overflow-hidden p-8 text-center">
      <div className="orb -top-20 left-10 h-52 w-52 bg-violet-200/60" />
      <div className="orb -bottom-20 right-10 h-52 w-52 bg-mint-200/60" />
      <div className="relative">
        <div className="flex justify-center"><Tiko mood="analysing" size={170} orbit /></div>
        <h1 className="mt-2 text-2xl font-extrabold">TIKO is reading your PDF…</h1>
        <p className="mt-1 text-sm font-semibold text-muted">{doc.filename} · {doc.pages} pages · this usually takes under a minute</p>
        <ol className="mx-auto mt-7 max-w-md space-y-2.5 text-left">
          {steps.map((s, i) => {
            const state = i < at ? 'done' : i === at ? 'running' : 'waiting'
            return (
              <motion.li key={s.key} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08 }}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3 ${state === 'running' ? 'border-violet-200 bg-violet-50' : state === 'done' ? 'border-mint-100 bg-mint-50' : 'border-slate-border bg-white'}`}>
                <span className={`grid h-9 w-9 place-items-center rounded-xl ${state === 'done' ? 'bg-mint-500 text-white' : state === 'running' ? 'bg-gradient-to-br from-violet-600 to-sky-500 text-white' : 'bg-paper text-ink/35'}`}>
                  {state === 'done' ? <CheckCircle2 size={18} /> : state === 'running' ? <Loader2 size={18} className="animate-spin" /> : <s.icon size={17} />}
                </span>
                <span className={`text-sm font-bold ${state === 'waiting' ? 'text-muted' : 'text-ink'}`}>{s.label}</span>
              </motion.li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- tab panels

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      <Tiko mood="thinking" size={110} />
      <p className="mt-3 max-w-md text-sm font-semibold text-secondary">{children}</p>
    </div>
  )
}

function Overview({ n, go }: { n: NotesContent; go: (t: Tab) => void }) {
  const tiles: { t: Tab; label: string; v: number; tint: string; icon: typeof Sigma }[] = [
    { t: 'concepts', label: 'Key concepts', v: n.concepts.length, tint: 'tint-violet text-violet-700', icon: Brain },
    { t: 'formulas', label: 'Formulas', v: n.formulas.length, tint: 'tint-sky text-sky-700', icon: Sigma },
    { t: 'questions', label: 'Important Qs', v: n.important_questions.length, tint: 'tint-sun text-sun-600', icon: ListChecks },
    { t: 'quiz', label: 'Quiz questions', v: n.mcqs.length + n.short_questions.length, tint: 'tint-mint text-mint-700', icon: CheckCircle2 },
    { t: 'flashcards', label: 'Flashcards', v: n.flashcards.length, tint: 'tint-coral text-coral-600', icon: Layers },
  ]
  return (
    <div className="space-y-5">
      <div className="card p-6">
        <SectionHead icon={<Sparkles size={18} />} title="In a nutshell" sub="The big ideas of your document" />
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {(n.summary_points.length ? n.summary_points : [n.summary]).map((p, i) => (
            <Reveal key={i} i={i}><li className="flex h-full gap-3 rounded-2xl bg-paper p-3.5 text-[15px] font-semibold leading-relaxed text-secondary">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-violet-600 to-sky-500 text-xs font-extrabold text-white">{i + 1}</span>{rt(p)}
            </li></Reveal>
          ))}
        </ul>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((x, i) => (
          <Reveal key={x.t} i={i}>
            <button onClick={() => go(x.t)} className={`group w-full rounded-3xl p-4 text-left transition hover:-translate-y-1 hover:shadow-[var(--shadow-lift)] cursor-pointer ${x.tint}`}>
              <x.icon size={20} />
              <div className="mt-3 font-display text-3xl font-extrabold text-ink tabular">{x.v}</div>
              <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wide opacity-80">{x.label}<ArrowRight size={13} className="opacity-0 transition group-hover:opacity-100" /></div>
            </button>
          </Reveal>
        ))}
      </div>
      <div className="card p-6">
        <SectionHead icon={<BookOpenText size={18} />} tint="bg-sky-100 text-sky-700" title="Chapter breakdown" sub={`${n.sections.length} sections`}
          right={<button onClick={() => go('summary')} className="text-sm font-bold text-violet-700 hover:underline cursor-pointer">Read all →</button>} />
        <div className="relative space-y-3 pl-6 before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-0.5 before:bg-gradient-to-b before:from-violet-300 before:to-sky-200">
          {n.sections.map((s, i) => (
            <div key={i} className="relative">
              <span className="absolute -left-6 top-1 h-5 w-5 rounded-full border-4 border-surface bg-violet-500 shadow" />
              <div className="font-bold text-ink">{s.title}</div>
              <div className="text-sm font-semibold text-muted line-clamp-2">{rt(s.summary)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function Summary({ n }: { n: NotesContent }) {
  const [open, setOpen] = useState<number | null>(0)
  return (
    <div className="space-y-5">
      <div className="card relative overflow-hidden p-6 sm:p-7">
        <div className="orb -right-10 -top-14 h-40 w-40 bg-sun-200/50" />
        <div className="relative flex gap-5">
          <div className="hidden sm:block"><Tiko mood="explaining" size={96} /></div>
          <div>
            <div className="kicker">Simple summary</div>
            <p className="mt-2 text-[16px] font-semibold leading-[1.75] text-secondary">{rt(n.summary)}</p>
          </div>
        </div>
      </div>
      <div className="space-y-3">
        {n.sections.map((s, i) => (
          <div key={i} className="card overflow-hidden">
            <button onClick={() => setOpen(o => o === i ? null : i)} className="flex w-full items-center gap-4 px-5 py-4 text-left cursor-pointer">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl tint-violet font-display font-extrabold text-violet-700">{i + 1}</span>
              <span className="flex-1 font-display font-bold">{s.title}</span>
              <ChevronDown size={18} className={`text-muted transition ${open === i ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {open === i && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="px-5 pb-5 pl-[4.75rem]">
                    <p className="text-[15px] font-semibold leading-relaxed text-secondary">{rt(s.summary)}</p>
                    {s.key_points.length > 0 && (
                      <ul className="mt-3 space-y-1.5">
                        {s.key_points.map((k, j) => <li key={j} className="flex gap-2 text-sm font-semibold text-secondary"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-mint-500" />{rt(k)}</li>)}
                      </ul>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </div>
  )
}

const CONCEPT_TINTS = ['tint-violet', 'tint-sky', 'tint-mint', 'tint-sun', 'tint-coral']

function Concepts({ n }: { n: NotesContent }) {
  if (!n.concepts.length) return <Empty>TIKO didn’t find distinct concepts in this document.</Empty>
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {n.concepts.map((c, i) => (
        <Reveal key={i} i={i}>
          <div className="card-interactive h-full p-5">
            <div className="flex items-center gap-3">
              <span className={`grid h-10 w-10 place-items-center rounded-2xl ${CONCEPT_TINTS[i % 5]}`}><Brain size={18} className="text-secondary" /></span>
              <h3 className="font-bold text-ink">{c.name}</h3>
            </div>
            <p className="mt-3 text-[15px] font-semibold leading-relaxed text-secondary">{rt(c.explanation)}</p>
            {c.example && <div className="mt-3 rounded-2xl bg-paper px-4 py-3 text-sm font-semibold text-secondary"><span className="kicker !text-sky-600 mr-1.5">Example</span>{rt(c.example)}</div>}
          </div>
        </Reveal>
      ))}
    </div>
  )
}

function Formulas({ n }: { n: NotesContent }) {
  if (!n.formulas.length) return <Empty>This document doesn’t contain formulas, so there’s no formula sheet. That’s normal for theory chapters.</Empty>
  return (
    <div className="space-y-4">
      <div className="card flex items-center gap-4 p-5 tint-sky !border-sky-100">
        <Sigma size={22} className="text-sky-600" />
        <div className="text-sm font-bold text-secondary">Your formula sheet: {n.formulas.length} formula{n.formulas.length > 1 ? 's' : ''} found in this document.</div>
      </div>
      {n.formulas.map((f, i) => (
        <Reveal key={i} i={i}>
          <div className="card grid gap-5 p-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div>
              <div className="kicker">{f.name}</div>
              <div className="mt-3 rounded-2xl notebook-grid border border-violet-100 px-5 py-5 text-center text-xl text-violet-800 overflow-x-auto">
                <MathText text={f.formula} />
              </div>
            </div>
            <div className="space-y-3 text-sm font-semibold leading-relaxed">
              <div><div className="mb-1 text-xs font-extrabold uppercase tracking-wide text-muted">What it means</div><p className="text-secondary">{rt(f.meaning)}</p></div>
              <div className="rounded-2xl bg-mint-50 px-4 py-3"><div className="mb-1 text-xs font-extrabold uppercase tracking-wide text-mint-700">When to use it</div><p className="text-secondary">{rt(f.when_to_use)}</p></div>
            </div>
          </div>
        </Reveal>
      ))}
    </div>
  )
}

function Questions({ n }: { n: NotesContent }) {
  const [shown, setShown] = useState<Set<number>>(new Set())
  if (!n.important_questions.length) return <Empty>No important questions were generated for this document.</Empty>
  const toggle = (i: number) => setShown(s => { const x = new Set(s); if (x.has(i)) x.delete(i); else x.add(i); return x })
  return (
    <div className="space-y-3">
      {n.important_questions.map((q, i) => (
        <Reveal key={i} i={i}>
          <div className="card p-5">
            <div className="flex items-start gap-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl tint-sun font-display font-extrabold text-sun-600">Q{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-bold text-ink leading-relaxed">{rt(q.question)}</p>
                  <span className="chip bg-violet-50 text-violet-700 border border-violet-100">{q.marks} mark{q.marks > 1 ? 's' : ''}</span>
                </div>
                <button onClick={() => toggle(i)} className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-violet-700 hover:underline cursor-pointer">
                  {shown.has(i) ? <EyeOff size={15} /> : <Eye size={15} />} {shown.has(i) ? 'Hide answer' : 'Show model answer'}
                </button>
                <AnimatePresence>
                  {shown.has(i) && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                      <div className="mt-3 rounded-2xl border border-mint-100 bg-mint-50 px-4 py-3 text-[15px] font-semibold leading-relaxed text-secondary">{rt(q.answer)}</div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </Reveal>
      ))}
    </div>
  )
}

function Quiz({ n }: { n: NotesContent }) {
  const [picked, setPicked] = useState<Record<number, number>>({})
  const [shortShown, setShortShown] = useState<Set<number>>(new Set())
  const answered = Object.keys(picked).length
  const correct = n.mcqs.filter((q, i) => picked[i] === q.answer_index).length
  const done = n.mcqs.length > 0 && answered === n.mcqs.length
  if (!n.mcqs.length && !n.short_questions.length) return <Empty>No quiz questions were generated for this document.</Empty>
  return (
    <div className="space-y-4">
      {n.mcqs.length > 0 && (
        <div className="card flex flex-wrap items-center gap-4 p-5">
          <div className="flex-1 min-w-[12rem]">
            <div className="flex justify-between text-sm font-bold"><span>Practice quiz</span><span className="tabular text-muted">{answered}/{n.mcqs.length} answered · {correct} correct</span></div>
            <Progress value={(answered / n.mcqs.length) * 100} className="mt-2" tint="bg-gradient-to-r from-mint-400 to-sky-500" />
          </div>
          {answered > 0 && <button onClick={() => setPicked({})} className="btn-ghost !py-2 !px-3.5 text-sm"><RotateCcw size={15} /> Restart</button>}
        </div>
      )}
      <AnimatePresence>
        {done && (
          <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="surface-hero flex items-center gap-5 p-5">
            <Tiko mood={correct / n.mcqs.length >= 0.7 ? 'celebrating' : 'encouraging'} size={96} />
            <div className="relative">
              <div className="font-display text-2xl font-extrabold">{correct} / {n.mcqs.length} correct</div>
              <div className="text-sm font-semibold text-white/80">{correct === n.mcqs.length ? 'Perfect score! You really know this chapter.' : correct / n.mcqs.length >= 0.7 ? 'Great work. Review the ones you missed, then try again!' : 'Good start! Read the explanations and have another go.'}</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {n.mcqs.map((q, i) => {
        const p = picked[i]
        const has = p !== undefined
        return (
          <Reveal key={i} i={i}>
            <div className="card p-5">
              <div className="flex gap-3"><span className="kicker !text-muted mt-0.5">Q{i + 1}</span><p className="font-bold leading-relaxed">{rt(q.question)}</p></div>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {q.options.map((o, j) => {
                  const isAns = j === q.answer_index
                  const style = !has ? 'border-slate-border bg-white hover:border-violet-300 hover:bg-violet-50/60'
                    : isAns ? 'border-mint-300 bg-mint-50 text-mint-700' : j === p ? 'border-coral-300 bg-coral-50 text-coral-600' : 'border-slate-border bg-white opacity-55'
                  return (
                    <motion.button key={j} whileTap={!has ? { scale: 0.98 } : undefined} disabled={has} onClick={() => setPicked(x => ({ ...x, [i]: j }))}
                      animate={has && j === p && !isAns ? { x: [0, -5, 5, -3, 0] } : {}} transition={{ duration: 0.35 }}
                      className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-[15px] font-bold transition ${style} ${has ? 'cursor-default' : 'cursor-pointer'}`}>
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-paper text-xs font-extrabold text-secondary">{String.fromCharCode(65 + j)}</span>
                      <span className="flex-1">{rt(o)}</span>
                      {has && isAns && <CheckCircle2 size={18} />}
                      {has && j === p && !isAns && <XCircle size={18} />}
                    </motion.button>
                  )
                })}
              </div>
              {has && (
                <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={`mt-3 rounded-2xl px-4 py-3 text-sm font-semibold ${p === q.answer_index ? 'bg-mint-50 text-secondary' : 'bg-sun-50 text-secondary'}`}>
                  <span className="font-extrabold">{p === q.answer_index ? 'Correct! ' : 'Not quite. '}</span>{rt(q.explanation)}
                </motion.div>
              )}
            </div>
          </Reveal>
        )
      })}
      {n.short_questions.length > 0 && (
        <div className="card p-5">
          <SectionHead icon={<ListChecks size={18} />} tint="bg-sun-100 text-sun-600" title="Short-answer practice" sub="Answer in your notebook, then check" />
          <div className="space-y-3">
            {n.short_questions.map((q, i) => (
              <div key={i} className="rounded-2xl bg-paper p-4">
                <p className="font-bold">{rt(q.question)}</p>
                {shortShown.has(i)
                  ? <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-2 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-secondary">{rt(q.answer)}</motion.p>
                  : <button onClick={() => setShortShown(s => new Set(s).add(i))} className="mt-2 text-sm font-bold text-violet-700 hover:underline cursor-pointer">Check my answer →</button>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function Flashcards({ n }: { n: NotesContent }) {
  const [order, setOrder] = useState(() => n.flashcards.map((_, i) => i))
  const [at, setAt] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [known, setKnown] = useState<Set<number>>(new Set())
  if (!n.flashcards.length) return <Empty>No flashcards were generated for this document.</Empty>
  const card = n.flashcards[order[at]]
  const go = (d: number) => { setFlipped(false); setAt(a => (a + d + order.length) % order.length) }
  const shuffle = () => { setOrder(o => [...o].sort(() => Math.random() - 0.5)); setAt(0); setFlipped(false) }
  const kindTint = card.kind === 'formula' ? 'from-sky-600 to-violet-600' : card.kind === 'definition' ? 'from-mint-600 to-sky-600' : 'from-violet-600 to-coral-500'
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between text-sm font-bold text-secondary">
        <span className="tabular">Card {at + 1} of {order.length} · {known.size} known</span>
        <button onClick={shuffle} className="btn-ghost !py-2 !px-3.5 text-sm"><Shuffle size={15} /> Shuffle</button>
      </div>
      <Progress value={((at + 1) / order.length) * 100} className="mb-5" />
      <div className={`flip ${flipped ? 'flipped' : ''} cursor-pointer select-none`} onClick={() => setFlipped(f => !f)}>
        <div className="flip-inner relative h-72 sm:h-80">
          <div className={`flip-face absolute inset-0 flex flex-col rounded-[2rem] bg-gradient-to-br p-7 text-white shadow-[var(--shadow-lift)] ${kindTint}`}>
            <div className="flex items-center justify-between"><span className="chip bg-white/20 capitalize">{card.kind}</span><span className="text-xs font-bold text-white/70">Tap to flip</span></div>
            <div className="flex flex-1 items-center justify-center text-center font-display text-2xl sm:text-3xl font-extrabold leading-snug"><MathText text={card.front} className="!font-[inherit]" /></div>
          </div>
          <div className="flip-face flip-back absolute inset-0 flex flex-col rounded-[2rem] border border-slate-border bg-white p-7 shadow-[var(--shadow-lift)]">
            <span className="kicker">Answer</span>
            <div className="flex flex-1 items-center justify-center overflow-y-auto text-center text-lg font-bold leading-relaxed text-secondary"><MathText text={card.back} className="!font-[inherit]" /></div>
          </div>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <button onClick={() => go(-1)} className="btn-ghost"><ArrowLeft size={17} /> Previous</button>
        <button onClick={() => { setKnown(k => new Set(k).add(order[at])); go(1) }} className="btn bg-mint-500 text-white hover:bg-mint-600"><CheckCircle2 size={17} /> I know this</button>
        <button onClick={() => go(1)} className="btn-primary">Next <ArrowRight size={17} /></button>
      </div>
    </div>
  )
}

function AskTiko({ doc, onHistory }: { doc: NoteDoc; onHistory: (h: NoteDoc['history']) => void }) {
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const suggestions = useMemo(() => {
    const n = doc.notes
    if (!n) return []
    return [
      n.concepts[0] && `Explain “${n.concepts[0].name}” in simple words`,
      n.formulas[0] && `When do I use the ${n.formulas[0].name}?`,
      'What are the most important points for my exam?',
    ].filter(Boolean) as string[]
  }, [doc.notes])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [doc.history.length, busy])

  const send = async (text: string) => {
    const t = text.trim()
    if (!t || busy) return
    setBusy(true); setErr(null); setQ('')
    onHistory([...doc.history, { role: 'student', text: t, at: Date.now() / 1000 }])
    try { onHistory((await api.noteAsk(doc.id, t)).history) } catch (e) {
      setErr((e as Error).message)
      onHistory(doc.history)
      setQ(t)
    } finally { setBusy(false) }
  }

  return (
    <div className="card flex h-[min(72vh,44rem)] flex-col overflow-hidden">
      <div className="flex items-center gap-3 border-b border-slate-border px-5 py-3.5 tint-violet">
        <Tiko mood={busy ? 'thinking' : 'explaining'} size={46} />
        <div><div className="font-display font-bold">Ask TIKO about this document</div><div className="text-xs font-semibold text-muted">Answers come only from {doc.filename}</div></div>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto scroll-thin p-5">
        {doc.history.length === 0 && (
          <div className="flex flex-col items-center py-6 text-center">
            <Tiko mood="encouraging" size={110} />
            <p className="mt-3 max-w-sm text-sm font-semibold text-secondary">Stuck on something in your notes? Ask me, and I’ll answer from your PDF and tell you which page it’s on.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {suggestions.map(s => <button key={s} onClick={() => send(s)} className="chip border border-violet-200 bg-white !py-2 !px-3.5 text-violet-700 hover:bg-violet-50 cursor-pointer">{s}</button>)}
            </div>
          </div>
        )}
        {doc.history.map((m, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`flex ${m.role === 'student' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] whitespace-pre-wrap rounded-3xl px-4 py-3 text-[15px] font-semibold leading-relaxed ${m.role === 'student' ? 'rounded-br-lg bg-gradient-to-br from-violet-600 to-sky-500 text-white' : 'rounded-bl-lg bg-paper text-secondary border border-slate-border/70'}`}>{rt(m.text)}</div>
          </motion.div>
        ))}
        {busy && (
          <div className="flex gap-1.5 rounded-3xl rounded-bl-lg bg-paper px-4 py-4 w-fit border border-slate-border/70">
            {[0, 1, 2].map(i => <motion.span key={i} className="h-2 w-2 rounded-full bg-violet-400" animate={{ y: [0, -5, 0] }} transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.15 }} />)}
          </div>
        )}
        <div ref={end} />
      </div>
      {err && <div className="mx-5 mb-2 rounded-xl bg-coral-50 px-3 py-2 text-sm font-bold text-coral-600">{err}</div>}
      <form onSubmit={e => { e.preventDefault(); send(q) }} className="flex gap-2 border-t border-slate-border p-3">
        <input value={q} onChange={e => setQ(e.target.value)} maxLength={600} placeholder="Ask a question about your document…" className="field flex-1" aria-label="Your question" />
        <button type="submit" disabled={busy || !q.trim()} className="btn-primary !px-4" aria-label="Send"><Send size={18} /></button>
      </form>
    </div>
  )
}
