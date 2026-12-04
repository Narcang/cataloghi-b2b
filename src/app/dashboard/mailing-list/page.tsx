import { createClient } from '@/utils/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Download } from 'lucide-react'
import Header from '@/components/Header'
import { getAppLocale } from '@/lib/localeServer'
import { tAdmin } from '@/lib/i18nAdmin'
import { tHeader } from '@/lib/i18n'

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
        <a
          href="/api/admin/profili/export-mailing"
          className="mt-8 inline-flex h-10 items-center gap-2 rounded-lg bg-[#060d41] px-4 text-sm font-semibold text-white hover:bg-[#0a155a] transition-colors"
        >
          <Download size={16} aria-hidden />
          {copy.esportaMailing}
        </a>
      </main>
    </div>
  )
}
