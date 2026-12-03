import { setManifest } from '../../lib/push'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { isDemo } from '../../backend'
import { DEMO_ACCOUNTS } from '../../backend/demo'
import { Banner, Button, Spinner } from '../../components/ui'
import { friendlyError } from '../../lib/errors'
import { toLoginEmail } from '../../lib/validation'
import { useStaffSession } from '../../state/staffSession'

export function LoginPage() {
  useEffect(() => {
    setManifest('/manifest-staff.webmanifest')
    return () => setManifest('/manifest.webmanifest')
  }, [])
  const { profile, loading, signIn } = useStaffSession()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/staff'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [as, setAs] = useState<'owner' | 'kitchen'>('owner')
  const emailId = useId()
  const passwordId = useId()

  if (loading) return <div className="grid min-h-dvh place-items-center"><Spinner label="Loading" /></div>
  if (profile) return <Navigate to={from.startsWith('/staff') ? from : '/staff'} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError('Enter your username and password.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await signIn(toLoginEmail(email), password)
      navigate(from.startsWith('/staff') ? from : '/staff', { replace: true })
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-ink px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center">
          <img src={`${import.meta.env.BASE_URL}brand/logo-320.webp`} alt="Neelaryan Café" width={120} height={120} className="rounded-3xl" />
          <h1 className="mt-5 text-2xl font-extrabold text-white">{as === 'owner' ? 'Admin sign in' : 'Staff sign in'}</h1>
          <p className="mt-1 text-sm text-white/65">
            {as === 'owner' ? 'Owner and managers: orders, menu, stock, money and settings.' : 'Waiters and cooks: live orders, the floor map, table calls and stock.'}
          </p>
        </div>
        <div role="tablist" aria-label="Who is signing in" className="mt-6 grid grid-cols-2 gap-1 rounded-2xl bg-white/10 p-1">
          {(['owner', 'kitchen'] as const).map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={as === r}
              onClick={() => { setAs(r); setError(null) }}
              className={`min-h-11 rounded-xl text-sm font-extrabold transition-colors ${as === r ? 'bg-brand text-ink' : 'text-white/75 hover:text-white'}`}
            >
              {r === 'owner' ? 'Admin login' : 'Staff login'}
            </button>
          ))}
        </div>
        <form onSubmit={submit} noValidate className="mt-3 space-y-4 rounded-3xl bg-surface p-5">
          {error && <Banner tone="danger">{error}</Banner>}
          <div>
            <label htmlFor={emailId} className="label">Username or email</label>
            <input id={emailId} type="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" className="field-input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label htmlFor={passwordId} className="label">Password</label>
            <input
              id={passwordId}
              type="password"
              autoComplete="current-password"
              className="field-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            Sign in
          </Button>
          <p className="text-center text-xs text-muted">Forgot your password? Ask the admin to reset it.</p>
        </form>

        {isDemo && (
          <div className="mt-4 rounded-3xl border border-white/15 p-4 text-sm text-white/80">
            <p className="font-bold text-white">Demo account — tap to fill</p>
            <ul className="mt-2 space-y-2">
              {DEMO_ACCOUNTS.filter((a) => a.role === as).map((a) => (
                <li key={a.email}>
                  <button
                    type="button"
                    className="w-full rounded-xl bg-white/10 px-3 py-2 text-left hover:bg-white/15"
                    onClick={() => {
                      setEmail(a.email)
                      setPassword(a.password)
                    }}
                  >
                    <span className="font-bold text-white">{a.role === 'owner' ? 'Admin' : 'Staff'}</span> · {a.email} / {a.password}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-6 text-center text-sm">
          <Link to="/" className="font-semibold text-white/70 underline underline-offset-4 hover:text-white">
            Go to the guest menu
          </Link>
        </p>
      </div>
    </main>
  )
}
