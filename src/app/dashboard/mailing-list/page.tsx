import { createClient } from '@/utils/supabase/server'
import { createServiceRoleSupabase } from '@/utils/supabase/service-role'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Download } from 'lucide-react'
import Header from '@/components/Header'
import CruscottoAccessi from '@/components/admin/CruscottoAccessi'
import { buildCruscottoRighe } from '@/lib/cruscottoAccessi'
import { getAppLocale } from '@/lib/localeServer'
import { tAdmin, tRuolo } from '@/lib/i18nAdmin'
import { tHeader } from '@/lib/i18n'
import { profiloToGerarchiaRow } from '@/lib/userHierarchy'

const RUOLI_MAILING = [
  'all',
  'admin',
  'manager',
  'agenzia',
  'agente',
  'back_office',
  'rivenditore',
  'distributore',
  'partner_dipendente',
  'studio',
  'studio_associato',
  'free',
] as const

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Mailing list · Ladiva Ceramica',
}

export default async function MailingListPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profilo } = await supabase.from('profili').select('ruolo').eq('id', user.id).single()
  const ruolo = profilo?.ruolo ?? 'free'
  if (ruolo !== 'admin' && ruolo !== 'manager') redirect('/dashboard')

  const locale = await getAppLocale()
  const copy = tAdmin(locale)
  const labels = tHeader(locale)
  const db = createServiceRoleSupabase() ?? supabase
  const [{ data: profiliCruscotto }, { data: linksCruscotto }] = await Promise.all([
    db
      .from('profili')
      .select('id, nome_completo, societa, email, area_geografica, ruolo, invitato_da, registrazione_approvata, seguito_da')
      .neq('ruolo', 'free')
      .limit(2000),
    db.from('connessioni_utente_operatore').select('utente_id, operatore_id').limit(2000),
  ])
  const righeCruscotto = buildCruscottoRighe(
    (profiliCruscotto ?? []).map((p) =>
      profiloToGerarchiaRow(
        {
          id: p.id,
          nome_completo: p.nome_completo,
          societa: p.societa,
          email: p.email,
          area_geografica: p.area_geografica,
          ruolo: p.ruolo,
          registrazione_approvata: p.registrazione_approvata,
          seguito_da: p.seguito_da,
        },
        p.invitato_da,
      ),
    ),
    linksCruscotto ?? [],
  )

  return (
    <div className="ladiva-root ladiva-root-app-dark min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 max-w-[1200px] w-full mx-auto p-6 md:p-10">
        <Link
          href="/dashboard"
          className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors"
        >
          <ArrowLeft size={15} /> Dashboard
        </Link>
        <h1 className="text-3xl md:text-4xl font-semibold text-zinc-900 tracking-tight mt-3">
          {labels.mailingList}
        </h1>
        <p className="text-sm text-zinc-600 mt-2 max-w-2xl">{copy.esportaMailingHelp}</p>
        <form action="/api/admin/profili/export-mailing" method="get" className="mt-8 flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="mailing-ruolo" className="text-xs font-medium uppercase tracking-wide text-zinc-600">
              {copy.campoRuolo}
            </label>
            <select
              id="mailing-ruolo"
              name="ruolo"
              defaultValue="all"
              className="h-10 min-w-[14rem] rounded-lg border border-black bg-zinc-50 px-3 text-sm text-zinc-900"
            >
              {RUOLI_MAILING.map((value) => (
                <option key={value} value={value}>
                  {tRuolo(locale, value)}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#060d41] px-4 text-sm font-semibold text-white hover:bg-[#0a155a] transition-colors"
          >
            <Download size={16} aria-hidden />
            {copy.esportaMailing}
          </button>
        </form>

        <CruscottoAccessi righe={righeCruscotto} />
      </main>
    </div>
  )
}
