import { createClient } from '@/utils/supabase/server'
import { createServiceRoleSupabase } from '@/utils/supabase/service-role'
import { getAdminDataSupabase } from '@/lib/mercatoServer'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Download } from 'lucide-react'
import Header from '@/components/Header'
import AdminProfiliPanel, { type ProfiloGestioneRow } from '@/components/admin/AdminProfiliPanel'
import GerarchiaUtentiTree from '@/components/admin/GerarchiaUtentiTree'
import InvitaUtente from '@/components/InvitaUtente'
import CreaAssociatoManuale from '@/components/admin/CreaAssociatoManuale'
import RipristinaAccessoEmail from '@/components/admin/RipristinaAccessoEmail'
import type { ProfiloGerarchiaRow } from '@/lib/userHierarchy'
import { getChildrenProfiles, getDescendantsByRole, profiloGerarchiaDisplayLabel, profiloToGerarchiaRow } from '@/lib/userHierarchy'
import { buildOperatoriInvitoMap, ruoliInvitabili } from '@/lib/inviteHierarchy'
import { findAuthUserByEmail } from '@/lib/ultimoAccessoUtenti'
import { getAppLocale } from '@/lib/localeServer'
import { tAdmin, tRuolo } from '@/lib/i18nAdmin'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Gestione Utenti · Ladiva Ceramica',
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[%_\\]/g, '\\$&')
}

const RUOLO_FILTER_VALUES = [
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

export default async function GestioneUtentiPage(props: {
  searchParams: Promise<{ ruolo?: string; nome?: string; message?: string }>
}) {
  const searchParams = await props.searchParams
  const ruoloFilter = searchParams?.ruolo ?? 'all'
  const nomeFilter = (searchParams?.nome ?? '').trim()
  const actionMessage = searchParams?.message ?? ''
  const locale = await getAppLocale()
  const copy = tAdmin(locale)

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profilo } = await supabase
    .from('profili')
    .select('id, nome_completo, ruolo, area_geografica, invitato_da')
    .eq('id', user.id)
    .single()

  const ruoloCorrente = profilo?.ruolo ?? 'free'
  const isAdmin = ruoloCorrente === 'admin'
  const isManager = isAdmin || ruoloCorrente === 'manager'
  const isAgenzia = ruoloCorrente === 'agenzia'

  if (!isManager && !isAgenzia) redirect('/dashboard')

  const adminDataClient = isAdmin ? (await getAdminDataSupabase()).client : null
  const svc = createServiceRoleSupabase() ?? adminDataClient ?? supabase
  const dataSource = svc
  const cataloghiSource = adminDataClient ?? supabase

  const profiloSel =
    'id, nome_completo, email, telefono, societa, area_geografica, citta, indirizzo, cap, aree_interesse, nazioni_interesse, citta_coperte, colore_area, ruolo, invitato_da, registrazione_approvata, creato_il, seguito_da, espositore_1, espositore_2, box_show_room_1, box_show_room_2, box_show_room_3, box_show_room_4, agenzia_campione_1, agenzia_campione_2, agenzia_catalogo_1, agenzia_catalogo_2, espositore_1_qta, espositore_2_qta, box_show_room_1_qta, box_show_room_2_qta, box_show_room_3_qta, box_show_room_4_qta, agenzia_campione_1_qta, agenzia_campione_2_qta, agenzia_catalogo_1_qta, agenzia_catalogo_2_qta, espositore_1_data, espositore_2_data, box_show_room_1_data, box_show_room_2_data, box_show_room_3_data, box_show_room_4_data, agenzia_campione_1_data, agenzia_campione_2_data, agenzia_catalogo_1_data, agenzia_catalogo_2_data, agenzia_catalogo_3, agenzia_catalogo_4, agenzia_catalogo_3_qta, agenzia_catalogo_4_qta, agenzia_catalogo_3_data, agenzia_catalogo_4_data, agenzia_campioni_aggiornato_il, agenzia_cataloghi_aggiornato_il, espositori_aggiornato_il, box_aggiornato_il, giro_visita, telefonata, note_visita, note_telefonata'

  let listaQuery = dataSource
    .from('profili')
    .select(profiloSel)
    .order('nome_completo', { ascending: true, nullsFirst: false })
    .limit(500)

  if (nomeFilter.length === 0) {
    if (ruoloFilter === 'free') {
      listaQuery = listaQuery.eq('ruolo', 'free')
    } else {
      listaQuery = listaQuery
        .neq('ruolo', 'free')
        .or('registrazione_approvata.eq.true,registrazione_approvata.is.null')
      if (ruoloFilter !== 'all') listaQuery = listaQuery.eq('ruolo', ruoloFilter)
    }
  } else {
    const q = `%${escapeIlikePattern(nomeFilter).replace(/"/g, '')}%`
    listaQuery = listaQuery.or(`nome_completo.ilike."${q}",societa.ilike."${q}",email.ilike."${q}"`)
    if (ruoloFilter !== 'all') listaQuery = listaQuery.eq('ruolo', ruoloFilter)
  }

  const privatiQuery =
    nomeFilter.length === 0 && ruoloFilter === 'all'
      ? dataSource
          .from('profili')
          .select(profiloSel)
          .eq('ruolo', 'free')
          .order('nome_completo', { ascending: true, nullsFirst: false })
          .limit(500)
      : null

  const pendQuery = dataSource
    .from('profili')
    .select(profiloSel)
    .eq('registrazione_approvata', false)
    .order('nome_completo', { ascending: true, nullsFirst: false })

  const linksQuery = svc
    .from('connessioni_utente_operatore')
    .select('utente_id, operatore_id')
    .limit(2000)

  // Albero sempre completo: i filtri lista non devono togliere i figli (es. "Test settembre" sotto Kanji).
  const gerarchiaQuery = svc
    .from('profili')
    .select('id, nome_completo, societa, email, area_geografica, ruolo, invitato_da, registrazione_approvata, seguito_da, espositore_1, espositore_2, box_show_room_1, box_show_room_2, box_show_room_3, box_show_room_4, agenzia_campione_1, agenzia_campione_2, agenzia_catalogo_1, agenzia_catalogo_2, espositore_1_qta, espositore_2_qta, box_show_room_1_qta, box_show_room_2_qta, box_show_room_3_qta, box_show_room_4_qta, agenzia_campione_1_qta, agenzia_campione_2_qta, agenzia_catalogo_1_qta, agenzia_catalogo_2_qta, espositore_1_data, espositore_2_data, box_show_room_1_data, box_show_room_2_data, box_show_room_3_data, box_show_room_4_data, agenzia_campione_1_data, agenzia_campione_2_data, agenzia_catalogo_1_data, agenzia_catalogo_2_data, agenzia_catalogo_3, agenzia_catalogo_4, agenzia_catalogo_3_qta, agenzia_catalogo_4_qta, agenzia_catalogo_3_data, agenzia_catalogo_4_data, agenzia_campioni_aggiornato_il, agenzia_cataloghi_aggiornato_il, espositori_aggiornato_il, box_aggiornato_il, giro_visita, telefonata, note_visita, note_telefonata')
    .neq('ruolo', 'free')
    .order('nome_completo', { ascending: true, nullsFirst: false })
    .limit(2000)

  /** Tutti gli utenti approvati, senza filtro area/nome: usati per associare il ruolo inferiore. */
  const associazioneQuery = svc
    .from('profili')
    .select('id, nome_completo, societa, email, area_geografica, ruolo, invitato_da, registrazione_approvata, seguito_da, espositore_1, espositore_2, box_show_room_1, box_show_room_2, box_show_room_3, box_show_room_4, agenzia_campione_1, agenzia_campione_2, agenzia_catalogo_1, agenzia_catalogo_2, espositore_1_qta, espositore_2_qta, box_show_room_1_qta, box_show_room_2_qta, box_show_room_3_qta, box_show_room_4_qta, agenzia_campione_1_qta, agenzia_campione_2_qta, agenzia_catalogo_1_qta, agenzia_catalogo_2_qta, espositore_1_data, espositore_2_data, box_show_room_1_data, box_show_room_2_data, box_show_room_3_data, box_show_room_4_data, agenzia_campione_1_data, agenzia_campione_2_data, agenzia_catalogo_1_data, agenzia_catalogo_2_data, agenzia_catalogo_3, agenzia_catalogo_4, agenzia_catalogo_3_qta, agenzia_catalogo_4_qta, agenzia_catalogo_3_data, agenzia_catalogo_4_data, agenzia_campioni_aggiornato_il, agenzia_cataloghi_aggiornato_il, espositori_aggiornato_il, box_aggiornato_il, giro_visita, telefonata, note_visita, note_telefonata')
    .neq('ruolo', 'free')
    .or('registrazione_approvata.eq.true,registrazione_approvata.is.null')
    .order('nome_completo', { ascending: true, nullsFirst: false })
    .limit(500)

  /** Cataloghi attivi per permessi per-utente. */
  const cataloghiQuery = cataloghiSource
    .from('cataloghi')
    .select('id, titolo, categoria, ruoli_visibili')
    .eq('stato_pubblicazione', 'attivo')
    .order('titolo', { ascending: true, nullsFirst: false })

  const permessiQuery = svc
    .from('catalogo_permessi_utente')
    .select('utente_id, catalogo_id')
    .limit(5000)

  const [pendRes, listaRes, linksRes, gerarchiaRes, associazioneRes, cataloghiRes, permessiRes, privatiRes] = await Promise.all([
    pendQuery,
    listaQuery,
    linksQuery,
    gerarchiaQuery,
    associazioneQuery,
    cataloghiQuery,
    permessiQuery,
    privatiQuery ?? Promise.resolve({ data: [] as ProfiloGestioneRow[] }),
  ])

  const profiliRegistrazionePendente = (pendRes.data ?? []) as ProfiloGestioneRow[]
  const profiliGestioneAdmin = (listaRes.data ?? []) as ProfiloGestioneRow[]
  const presentiInLista = new Set(profiliGestioneAdmin.map((p) => p.id))
  for (const row of (privatiRes.data ?? []) as ProfiloGestioneRow[]) {
    if (!presentiInLista.has(row.id)) profiliGestioneAdmin.push(row)
  }
  const connessioniUtenteOperatoreRows = (linksRes.data ?? []) as { utente_id: string; operatore_id: string }[]
  const profiliGerarchia = (gerarchiaRes.data ?? []) as ProfiloGerarchiaRow[]
  const profiliAssociazione = (associazioneRes.data ?? []) as ProfiloGerarchiaRow[]
  const allCataloghi = (cataloghiRes.data ?? []) as { id: string; titolo: string | null; categoria: string | null; ruoli_visibili: string[] }[]
  const permessiPronti = !permessiRes.error
  const permessiPerUtente: Record<string, string[]> = {}
  if (permessiPronti) {
    for (const row of permessiRes.data ?? []) {
      const ids = permessiPerUtente[row.utente_id] ?? []
      ids.push(row.catalogo_id)
      permessiPerUtente[row.utente_id] = ids
    }
  }

  // L'ultimo accesso arriva dopo, da /api/admin/ultimo-accesso: listUsers in questa
  // risposta superava i 25s di Vercel e la pagina non si apriva.
  const svcAuthLastSignIn = createServiceRoleSupabase()

  let ricercaAuthNotice: string | null = null
  const emailCercata = nomeFilter.includes('@') ? nomeFilter.trim().toLowerCase() : ''
  if (emailCercata && svcAuthLastSignIn) {
    try {
      const authUser = await findAuthUserByEmail(svcAuthLastSignIn, emailCercata, 4000)
      const inLista = profiliGestioneAdmin.some(
        (p) => p.id === authUser?.id || (p.email ?? '').toLowerCase() === emailCercata,
      )
      const inPendenti = profiliRegistrazionePendente.some(
        (p) => p.id === authUser?.id || (p.email ?? '').toLowerCase() === emailCercata,
      )
      if (authUser && !inLista && !inPendenti) {
        ricercaAuthNotice = `Account Authentication trovato (${authUser.email}) ma senza profilo in Gestione utenti. Per farlo accedere va ricreato il profilo (agente) e collegato a La Diva. Se l’email è ancora in Authentication, una nuova registrazione con lo stesso indirizzo non parte.`
      } else if (!authUser && !inLista && !inPendenti) {
        ricercaAuthNotice = `Nessun utente registrato con ${emailCercata}, né nei profili né in Authentication.`
      }
    } catch (error) {
      console.error('gestione-utenti: ricerca email auth', error)
    }
  }

  let profiliGestioneAgenzia: ProfiloGestioneRow[] = []
  let profiliGerarchiaAgenzia: ProfiloGerarchiaRow[] = []
  let linksAgenzia: { utente_id: string; operatore_id: string }[] = []

  if (isAgenzia && profilo) {
    const agenziaRow = profiloToGerarchiaRow(
      { ...profilo, email: user.email ?? null },
      profilo.invitato_da ?? null,
    )
    const allProfiliRes = await svc
      .from('profili')
      .select(
        'id, nome_completo, societa, email, area_geografica, ruolo, invitato_da, registrazione_approvata, seguito_da, espositore_1, espositore_2, box_show_room_1, box_show_room_2, box_show_room_3, box_show_room_4, agenzia_campione_1, agenzia_campione_2, agenzia_catalogo_1, agenzia_catalogo_2, espositore_1_qta, espositore_2_qta, box_show_room_1_qta, box_show_room_2_qta, box_show_room_3_qta, box_show_room_4_qta, agenzia_campione_1_qta, agenzia_campione_2_qta, agenzia_catalogo_1_qta, agenzia_catalogo_2_qta, espositore_1_data, espositore_2_data, box_show_room_1_data, box_show_room_2_data, box_show_room_3_data, box_show_room_4_data, agenzia_campione_1_data, agenzia_campione_2_data, agenzia_catalogo_1_data, agenzia_catalogo_2_data, agenzia_catalogo_3, agenzia_catalogo_4, agenzia_catalogo_3_qta, agenzia_catalogo_4_qta, agenzia_catalogo_3_data, agenzia_catalogo_4_data, agenzia_campioni_aggiornato_il, agenzia_cataloghi_aggiornato_il, espositori_aggiornato_il, box_aggiornato_il, giro_visita, telefonata, note_visita, note_telefonata, telefono, creato_il',
      )
      .neq('ruolo', 'free')
      .or('registrazione_approvata.eq.true,registrazione_approvata.is.null')
      .order('nome_completo', { ascending: true, nullsFirst: false })
      .limit(500)

    const allLinksRes = await svc
      .from('connessioni_utente_operatore')
      .select('utente_id, operatore_id')
      .limit(2000)

    profiliGerarchiaAgenzia = (allProfiliRes.data ?? []) as ProfiloGerarchiaRow[]
    linksAgenzia = (allLinksRes.data ?? []) as { utente_id: string; operatore_id: string }[]

    const rivenditori = getDescendantsByRole(
      user.id,
      agenziaRow,
      'rivenditore',
      profiliGerarchiaAgenzia,
      linksAgenzia,
    )
    profiliGestioneAgenzia = rivenditori as unknown as ProfiloGestioneRow[]
  }

  const managerOptions = profiliAssociazione
    .filter((p) => p.ruolo === 'manager')
    .map((p) => ({ id: p.id, label: profiloGerarchiaDisplayLabel(p) }))
  const agenziaOptions = profiliAssociazione
    .filter((p) => p.ruolo === 'agenzia')
    .map((p) => ({ id: p.id, label: profiloGerarchiaDisplayLabel(p) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'it', { sensitivity: 'base' }))
  const rivenditoreOptions = profiliAssociazione
    .filter((p) => p.ruolo === 'rivenditore')
    .map((p) => ({ id: p.id, label: profiloGerarchiaDisplayLabel(p) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'it', { sensitivity: 'base' }))
  const studioOptions = profiliAssociazione
    .filter((p) => p.ruolo === 'studio')
    .map((p) => ({ id: p.id, label: profiloGerarchiaDisplayLabel(p) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'it', { sensitivity: 'base' }))

  function operatoriDi(genitoreRuolo: string, figliRuoli: string[]) {
    const map: Record<string, { id: string; label: string }[]> = {}
    for (const genitore of profiliGerarchia.filter((p) => p.ruolo === genitoreRuolo)) {
      map[genitore.id] = getChildrenProfiles(
        genitore.id,
        genitore,
        user!.id,
        ruoloCorrente,
        profiliGerarchia,
        connessioniUtenteOperatoreRows,
      )
        .filter((p) => figliRuoli.includes(p.ruolo))
        .map((p) => ({
          id: p.id,
          label:
            p.ruolo === 'back_office'
              ? `${profiloGerarchiaDisplayLabel(p)} · Back-Office`
              : profiloGerarchiaDisplayLabel(p),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'it', { sensitivity: 'base' }))
    }
    return map
  }

  const agentiPerAgenzia = operatoriDi('agenzia', ['agente', 'back_office'])
  const venditoriPerRivenditore = operatoriDi('rivenditore', ['distributore'])

  return (
    <div className="ladiva-root ladiva-root-app-dark min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 max-w-[1200px] w-full mx-auto p-6 md:p-10 space-y-12">

        {/* Back + titolo */}
        <div>
          <Link
            href="/dashboard"
            className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            <ArrowLeft size={15} /> Dashboard
          </Link>
          <h1 className="text-3xl md:text-4xl font-semibold text-zinc-900 tracking-tight mt-3">
            {isAgenzia ? copy.gestioneRivenditori : copy.gestioneUtenti}
          </h1>
          {isAgenzia ? (
            <p className="text-sm text-zinc-600 mt-2 max-w-2xl">
              {copy.gestioneRivenditoriHelp}
            </p>
          ) : null}
        </div>

        {actionMessage ? (
          <div className="rounded-xl border border-black bg-white px-4 py-3 text-sm text-[#060d41]">
            {actionMessage}
          </div>
        ) : null}

        {ricercaAuthNotice ? (
          <div className="rounded-xl border border-amber-700 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            {ricercaAuthNotice}
          </div>
        ) : null}

        {isManager && emailCercata ? <RipristinaAccessoEmail email={emailCercata} /> : null}

        {isAgenzia ? (
          <AdminProfiliPanel
            currentUserId={user.id}
            profiliPendenti={[]}
            profiliLista={profiliGestioneAgenzia}
            profiliGerarchia={profiliGerarchiaAgenzia}
            links={linksAgenzia}
            allCataloghi={[]}
            readOnly
            agenziaRivenditoriMode
            canEditRivenditoreAsAgenzia
            apriProfiliDiDefault
          />
        ) : (
          <>
        {/* Filtro */}
        <section id="filtro-utenti" className="border border-black rounded-2xl bg-white p-5">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
            <div>
              <h2 className="text-xl text-zinc-900 font-medium">{copy.filtraUtenti}</h2>
              <p className="text-sm text-zinc-600 mt-1">{copy.filtraUtentiHelp}</p>
            </div>
            <form className="flex flex-wrap items-center gap-3" method="get">
              <input
                type="search"
                name="nome"
                defaultValue={nomeFilter}
                placeholder={copy.placeholderNome}
                aria-label={copy.cercaNome}
                className="h-10 min-w-[10rem] flex-1 rounded-lg border border-black bg-zinc-50 px-3 text-sm text-zinc-900 placeholder:text-zinc-500"
              />
              <select
                name="ruolo"
                defaultValue={ruoloFilter}
                className="h-10 rounded-lg border border-black bg-zinc-50 px-3 text-sm text-zinc-900"
              >
                {RUOLO_FILTER_VALUES.map((value) => (
                  <option key={value} value={value}>{tRuolo(locale, value)}</option>
                ))}
              </select>
              <button
                type="submit"
                className="h-10 rounded-lg bg-[#060d41] text-white px-4 text-sm font-semibold hover:bg-[#0a155a] transition-colors"
              >
                {copy.applica}
              </button>
            </form>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-zinc-200 pt-4">
            <a
              href="/api/admin/profili/export-mailing"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-black bg-white px-4 text-sm font-semibold text-[#060d41] hover:bg-zinc-50"
            >
              <Download size={16} aria-hidden />
              {copy.esportaMailing}
            </a>
            <p className="text-sm text-zinc-600">{copy.esportaMailingHelp}</p>
          </div>
        </section>

        {/* Struttura organizzativa (matrioska) */}
        <GerarchiaUtentiTree
          currentUserId={user.id}
          viewerRole={ruoloCorrente}
          profili={profiliGerarchia}
          links={connessioniUtenteOperatoreRows}
        />

        {/* Gestione profili */}
        <AdminProfiliPanel
          currentUserId={user.id}
          profiliPendenti={profiliRegistrazionePendente}
          profiliLista={profiliGestioneAdmin}
          profiliGerarchia={profiliGerarchia}
          links={connessioniUtenteOperatoreRows}
          allCataloghi={allCataloghi}
          permessiPerUtente={permessiPerUtente}
          permessiPronti={permessiPronti}
          readOnly={false}
          canDeleteUtenti={isAdmin}
          canReviewPending={isManager}
          canEditSpecializzazione={isManager}
          canManageCataloghi={isManager}
          canCreateAssociati={isManager}
          canManageSpecializzazioneOpzioni={isAdmin}
          cercaAttiva={nomeFilter.length > 0}
        />

        <section className="border border-black rounded-2xl bg-white p-5 space-y-8">
          <div>
            <h2 className="text-xl text-zinc-900 font-medium">{copy.creaManualeAgenziaRivenditore}</h2>
            <p className="text-sm text-zinc-600 mt-1">{copy.creaManualeAgenziaRivenditoreHelp}</p>
          </div>
          <CreaAssociatoManuale
            ruoliSelezionabili={[
              { value: 'agenzia', label: 'Agenzia' },
              { value: 'rivenditore', label: 'Rivenditore' },
              { value: 'distributore', label: 'Venditore' },
              { value: 'studio', label: 'Sede Studio' },
              { value: 'studio_associato', label: 'Studio' },
            ]}
            parentByRuolo={{
              agenzia:
                ruoloCorrente === 'manager'
                  ? {
                      parentId: user.id,
                      parentLabel: profilo?.nome_completo || user.email || copy.utenteSenzaNome,
                    }
                  : {
                      options: managerOptions,
                      selectLabel: copy.collegaManager,
                      allowEmpty: true,
                      emptyParentLabel: copy.nessunCollegamento,
                    },
              rivenditore: {
                options: agenziaOptions.map((o) => ({ ...o, ruolo: 'agenzia' })),
                selectLabel: copy.collegaAgenzia,
                allowEmpty: true,
                emptyParentLabel: copy.nessunCollegamento,
                operatoriPerGenitore: agentiPerAgenzia,
              },
              studio: {
                options: [
                  ...agenziaOptions.map((o) => ({ ...o, ruolo: 'agenzia', label: `${o.label} · Agenzia` })),
                  ...rivenditoreOptions.map((o) => ({ ...o, ruolo: 'rivenditore', label: `${o.label} · Rivenditore` })),
                ].sort((a, b) => a.label.localeCompare(b.label, 'it', { sensitivity: 'base' })),
                selectLabel: 'Collega a un’agenzia o a un rivenditore (opzionale)',
                allowEmpty: true,
                emptyParentLabel: copy.nessunCollegamento,
                operatoriPerGenitore: { ...agentiPerAgenzia, ...venditoriPerRivenditore },
              },
              distributore: {
                options: rivenditoreOptions,
                selectLabel: 'Collega a rivenditore',
                allowEmpty: false,
              },
              studio_associato: {
                options: studioOptions,
                selectLabel: 'Collega a sede studio',
                allowEmpty: false,
              },
            }}
          />
        </section>

        {ruoliInvitabili(ruoloCorrente).length > 0 ? (
        <section className="border border-black rounded-2xl bg-white p-6">
          <h2 className="text-xl text-zinc-900 font-medium mb-1">{copy.invitaUtenti}</h2>
          <p className="text-sm text-zinc-500 mb-4">
            {copy.invitaHelp}
          </p>
          <InvitaUtente
            ruoloCorrente={ruoloCorrente}
            parentOptionsByCategoria={{
              agenzia: agenziaOptions,
              rivenditore: rivenditoreOptions,
              studio: studioOptions,
            }}
            operatoriPerGenitore={buildOperatoriInvitoMap(
              profiliGerarchia,
              connessioniUtenteOperatoreRows,
            )}
          />
        </section>
        ) : null}
          </>
        )}

      </main>

      <footer className="ladiva-footer ladiva-footer--compact ladiva-footer-home-strip mt-auto">
        <div className="ladiva-home-footer-inner">
          <p className="text-sm max-w-3xl mx-auto text-center">
            © {new Date().getFullYear()} Ladiva Ceramica · Carpineti (RE), Italia
            {' · '}
            <Link href="/dashboard" className="ladiva-footer-link whitespace-nowrap">← Dashboard</Link>
          </p>
        </div>
      </footer>
    </div>
  )
}
