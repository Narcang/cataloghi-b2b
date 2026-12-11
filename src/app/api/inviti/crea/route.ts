import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { createServiceRoleSupabase } from '@/utils/supabase/service-role'
import {
  INVITO_CATEGORIA_PARENT,
  puoInvitare,
  seguitoAppartieneASede,
} from '@/lib/inviteHierarchy'
import { propagaAssociazioneSede } from '@/lib/propagaSeguitoSede'
import {
  chiSegueQuestoProfilo,
  filterProfiliInHierarchySubtree,
  profiloToGerarchiaRow,
  resolveAgenziaParentForAgent,
  type ProfiloGerarchiaRow,
} from '@/lib/userHierarchy'

function jsonResponse(ok: boolean, message: string, status: number, data?: Record<string, unknown>) {
  return NextResponse.json({ ok, message, ...data }, { status })
}

function pulisci(value: unknown): string {
  return String(value ?? '').trim()
}

const RUOLI_CREA_RIVENDITORE = new Set(['admin', 'manager', 'agente', 'back_office'])

type DbInviti = NonNullable<ReturnType<typeof createServiceRoleSupabase>>

/** Rivenditore scritto nell'invito di un venditore: se il nome c'è già, si riusa. */
async function rivenditorePerInvitoVenditore(
  svc: DbInviti,
  callerId: string,
  callerRuolo: string,
  societa: string,
): Promise<{ id: string; creato: boolean } | { message: string }> {
  const nome = societa.trim().slice(0, 180)
  if (!nome) return { message: 'Scrivi la società del rivenditore' }
  const key = nome.toLocaleLowerCase('it')

  const [{ data: profili }, { data: links }] = await Promise.all([
    svc
      .from('profili')
      .select('id, nome_completo, societa, email, area_geografica, ruolo, invitato_da, registrazione_approvata, seguito_da')
      .neq('ruolo', 'free')
      .limit(2000),
    svc.from('connessioni_utente_operatore').select('utente_id, operatore_id').limit(2000),
  ])
  const rows = (profili ?? []) as ProfiloGerarchiaRow[]
  const linkRows = links ?? []

  let esistenti = rows.filter(
    (row) =>
      row.ruolo === 'rivenditore' &&
      (row.societa || row.nome_completo || '').trim().toLocaleLowerCase('it') === key,
  )
  if (callerRuolo === 'agente' || callerRuolo === 'back_office') {
    const caller = rows.find((row) => row.id === callerId)
    const agenzia = caller ? resolveAgenziaParentForAgent(caller, rows, linkRows) : null
    if (agenzia) {
      const ids = new Set(
        filterProfiliInHierarchySubtree(profiloToGerarchiaRow(agenzia, agenzia.invitato_da), rows, linkRows).map(
          (row) => row.id,
        ),
      )
      esistenti = esistenti.filter((row) => ids.has(row.id) || row.invitato_da === callerId)
    } else {
      esistenti = esistenti.filter((row) => row.invitato_da === callerId)
    }
  }
  esistenti.sort((a, b) => (a.societa || a.nome_completo || '').localeCompare(b.societa || b.nome_completo || '', 'it'))
  if (esistenti[0]) return { id: esistenti[0].id, creato: false }

  const email = `rivenditore-${crypto.randomUUID()}@manuale.ladiva.local`
  const { data: created, error: createErr } = await svc.auth.admin.createUser({
    email,
    password: crypto.randomUUID() + crypto.randomUUID(),
    email_confirm: true,
    user_metadata: {
      registration_flow: 'portale_self',
      nome_completo: nome,
      societa: nome,
      invito_ruolo: 'rivenditore',
      invito_da: callerId,
      inserito_manualmente: true,
    },
  })
  if (createErr || !created?.user?.id) {
    console.error('inviti crea rivenditore', createErr?.message)
    return { message: 'Non sono riuscito a creare il rivenditore' }
  }
  const nuovoId = created.user.id

  for (let attempt = 0; attempt < 6; attempt++) {
    const { data: row } = await svc.from('profili').select('id').eq('id', nuovoId).maybeSingle()
    if (row) break
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  await svc.from('profili').update({
    ruolo: 'rivenditore',
    societa: nome,
    nome_completo: nome,
    registrazione_approvata: true,
    invitato_da: callerId,
  }).eq('id', nuovoId)

  await svc.from('connessioni_utente_operatore').upsert(
    [
      { utente_id: callerId, operatore_id: nuovoId },
      { utente_id: nuovoId, operatore_id: callerId },
    ],
    { onConflict: 'utente_id,operatore_id', ignoreDuplicates: true },
  )
  await propagaAssociazioneSede(
    svc,
    { id: callerId, ruolo: callerRuolo },
    { id: nuovoId, ruolo: 'rivenditore' },
    'add',
  )

  return { id: nuovoId, creato: true }
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return jsonResponse(false, 'Sessione scaduta o non autenticato', 401)
  }

  const { data: profilo } = await supabase
    .from('profili')
    .select('ruolo')
    .eq('id', user.id)
    .single()

  const ruoloInvitante = profilo?.ruolo ?? ''
  if (!ruoloInvitante) {
    return jsonResponse(false, 'Profilo non trovato', 403)
  }

  let body: { ruolo_invitato?: string; multi_uso?: boolean; associato_a?: string; seguito_id?: string; nuovo_rivenditore?: string }
  try {
    body = await request.json()
  } catch {
    return jsonResponse(false, 'JSON non valido', 400)
  }

  const ruoloInvitato = pulisci(body.ruolo_invitato)
  if (!ruoloInvitato) {
    return jsonResponse(false, 'ruolo_invitato obbligatorio', 400)
  }

  if (!puoInvitare(ruoloInvitante, ruoloInvitato)) {
    return jsonResponse(false, `Il ruolo "${ruoloInvitante}" non può invitare "${ruoloInvitato}"`, 403)
  }

  const multiUso = body.multi_uso === true
  const nuovoRivenditore = pulisci(body.nuovo_rivenditore).slice(0, 180)
  const associatoA = nuovoRivenditore ? '' : pulisci(body.associato_a)
  const seguitoId = nuovoRivenditore ? '' : pulisci(body.seguito_id)
  let rivenditoreCreato = false
  let rivenditoreEsistente = false
  const isPrivileged = ruoloInvitante === 'admin' || ruoloInvitante === 'manager'
  const canChooseCompanyParent =
    ruoloInvitante === 'agenzia' || ruoloInvitante === 'agente' || ruoloInvitante === 'back_office'

  const svc = createServiceRoleSupabase()
  if (!svc) {
    return jsonResponse(false, 'Configurazione server incompleta', 500)
  }

  let associatoAValidato: string | null = null
  let seguitoValidato: string | null = null
  let sedeScelta: ProfiloGerarchiaRow | null = null
  let rowsInvito: ProfiloGerarchiaRow[] = []
  let linkRowsInvito: { utente_id: string; operatore_id: string }[] = []
  if (nuovoRivenditore) {
    if (ruoloInvitato !== 'distributore' || !RUOLI_CREA_RIVENDITORE.has(ruoloInvitante)) {
      return jsonResponse(false, 'Non puoi creare un rivenditore per questo invito', 403)
    }
    const esito = await rivenditorePerInvitoVenditore(svc, user.id, ruoloInvitante, nuovoRivenditore)
    if ('message' in esito) return jsonResponse(false, esito.message, 400)
    associatoAValidato = esito.id
    rivenditoreCreato = esito.creato
    rivenditoreEsistente = !esito.creato
  }

  if (associatoA) {
    if (!isPrivileged && !canChooseCompanyParent) {
      return jsonResponse(false, 'Non puoi scegliere il collegamento per questo invito', 403)
    }
    const parentAtteso = INVITO_CATEGORIA_PARENT[ruoloInvitato]
    if (!parentAtteso) {
      return jsonResponse(false, 'Questo ruolo non prevede un collegamento', 400)
    }
    const [{ data: profili }, { data: links }] = await Promise.all([
      svc
        .from('profili')
        .select('id, nome_completo, societa, email, area_geografica, ruolo, invitato_da, registrazione_approvata, seguito_da')
        .neq('ruolo', 'free')
        .limit(2000),
      svc
        .from('connessioni_utente_operatore')
        .select('utente_id, operatore_id')
        .limit(2000),
    ])
    const rows = (profili ?? []) as ProfiloGerarchiaRow[]
    const linkRows = links ?? []
    rowsInvito = rows
    linkRowsInvito = linkRows
    const scelto = rows.find((row) => row.id === associatoA)
    if (!scelto) {
      return jsonResponse(false, 'Collegamento non valido per il ruolo scelto', 400)
    }
    const eSede = scelto.ruolo === parentAtteso

    let sediConsentite = rows.filter((row) => row.ruolo === parentAtteso)
    if (!isPrivileged) {
      const caller = rows.find((row) => row.id === user.id)
      const agenzia =
        caller?.ruolo === 'agenzia'
          ? caller
          : caller
            ? resolveAgenziaParentForAgent(caller, rows, linkRows)
            : null
      if (!agenzia) {
        return jsonResponse(false, 'Agenzia non trovata', 400)
      }
      const profiliAgenzia = filterProfiliInHierarchySubtree(
        profiloToGerarchiaRow(agenzia, agenzia.invitato_da),
        rows,
        linkRows,
      )
      const idsAgenzia = new Set(profiliAgenzia.map((row) => row.id))
      if (eSede && !idsAgenzia.has(scelto.id)) {
        return jsonResponse(false, 'Il collegamento scelto non appartiene alla tua agenzia', 403)
      }
      sediConsentite = sediConsentite.filter((row) => idsAgenzia.has(row.id))
    }

    if (
      !eSede &&
      !seguitoAppartieneASede(scelto.id, sediConsentite, rows, linkRows)
    ) {
      return jsonResponse(
        false,
        isPrivileged
          ? 'Collegamento non valido per il ruolo scelto'
          : 'Il collegamento scelto non appartiene alla tua agenzia',
        isPrivileged ? 400 : 403,
      )
    }
    associatoAValidato = scelto.id
    if (eSede) sedeScelta = scelto
  }

  if (seguitoId) {
    if (!sedeScelta) {
      return jsonResponse(false, 'Scegli prima la sede, poi chi la segue', 400)
    }
    const segue = chiSegueQuestoProfilo(sedeScelta, rowsInvito, linkRowsInvito)
    if (!segue.some((p) => p.id === seguitoId)) {
      return jsonResponse(false, 'La persona scelta non segue questa sede', 400)
    }
    seguitoValidato = seguitoId
  }

  const token = crypto.randomUUID()

  const { error } = await svc
    .from('inviti')
    .insert({
      token,
      creato_da: user.id,
      ruolo_invitato: ruoloInvitato,
      multi_uso: multiUso,
      associato_a: associatoAValidato,
    })

  if (error) {
    console.error('inviti insert', error)
    return jsonResponse(false, 'Errore nella creazione del link', 500)
  }

  const baseUrl = request.headers.get('origin') ?? process.env.NEXT_PUBLIC_APP_URL ?? ''
  const link = seguitoValidato
    ? `${baseUrl}/registrazione?token=${token}&seguito=${seguitoValidato}`
    : `${baseUrl}/registrazione?token=${token}`

  return jsonResponse(true, 'Link creato', 200, {
    link,
    token,
    rivenditore_creato: rivenditoreCreato,
    rivenditore_esistente: rivenditoreEsistente,
  })
}
