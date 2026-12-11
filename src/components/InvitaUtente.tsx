'use client'

import { useState } from 'react'
import { INVITO_CATEGORIA_PARENT, ruoliInvitabili } from '@/lib/inviteHierarchy'
import { useAppLocale } from '@/lib/useAppLocale'
import { tAdmin, tRuolo, tRuoloInvito } from '@/lib/i18nAdmin'

type ParentOption = { id: string; label: string }

type Props = {
  ruoloCorrente: string
  /** Entità disponibili nel perimetro dell'utente a cui collegare il nuovo profilo. */
  parentOptionsByCategoria?: Partial<Record<string, ParentOption[]>>
  /** Operatori diretti di ogni sede, indicizzati per id della sede. */
  operatoriPerGenitore?: Record<string, ParentOption[]>
}

export default function InvitaUtente({
  ruoloCorrente,
  parentOptionsByCategoria,
  operatoriPerGenitore,
}: Props) {
  const locale = useAppLocale()
  const copy = tAdmin(locale)
  const opzioni = ruoliInvitabili(ruoloCorrente)
  const [ruoloSelezionato, setRuoloSelezionato] = useState('')
  const [associatoA, setAssociatoA] = useState('')
  const [nuovoRivenditore, setNuovoRivenditore] = useState('')
  const [operatoreId, setOperatoreId] = useState('')
  const [nota, setNota] = useState<string | null>(null)
  const [multiUso, setMultiUso] = useState(false)
  const [loading, setLoading] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copiato, setCopiato] = useState(false)

  if (opzioni.length === 0) return null

  const parentCategoria = ruoloSelezionato ? INVITO_CATEGORIA_PARENT[ruoloSelezionato] : undefined
  const mostraCollegamento = Boolean(
    parentCategoria &&
      parentOptionsByCategoria &&
      Object.prototype.hasOwnProperty.call(parentOptionsByCategoria, parentCategoria),
  )
  const parentOptions =
    mostraCollegamento && parentCategoria
      ? (parentOptionsByCategoria?.[parentCategoria] ?? [])
      : null
  const operatoriDellaSede = associatoA ? (operatoriPerGenitore?.[associatoA] ?? []) : null
  const etichettaOperatore =
    parentCategoria === 'rivenditore'
      ? copy.operatoreInvitoRivenditore
      : parentCategoria === 'studio'
        ? copy.operatoreInvitoStudio
        : copy.operatoreInvitoAgenzia
  const nessunOperatore =
    parentCategoria === 'rivenditore'
      ? copy.nessunVenditoreInvito
      : parentCategoria === 'studio'
        ? copy.nessunStudioInvito
        : copy.nessunAgenteInvito
  const puoCreareRivenditore =
    parentCategoria === 'rivenditore' &&
    (ruoloCorrente === 'admin' ||
      ruoloCorrente === 'manager' ||
      ruoloCorrente === 'agente' ||
      ruoloCorrente === 'back_office')
  const nomeNuovoRivenditore = nuovoRivenditore.trim()

  async function handleCrea() {
    setLoading(true)
    setError(null)
    setLink(null)
    setNota(null)
    setCopiato(false)

    try {
      const res = await fetch('/api/inviti/crea', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          ruolo_invitato: ruoloSelezionato,
          multi_uso: multiUso,
          ...(nomeNuovoRivenditore
            ? { nuovo_rivenditore: nomeNuovoRivenditore }
            : associatoA
              ? { associato_a: associatoA }
              : {}),
          ...(!nomeNuovoRivenditore && operatoreId ? { seguito_id: operatoreId } : {}),
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.ok) {
        setError(json.message ?? 'Errore nella creazione del link')
      } else {
        setLink(json.link)
        if (json.rivenditore_creato) setNota(copy.invitaRivenditoreCreato)
        else if (json.rivenditore_esistente) setNota(copy.invitaRivenditoreEsistente)
      }
    } catch {
      setError('Errore di rete')
    } finally {
      setLoading(false)
    }
  }

  async function handleCopia() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setCopiato(true)
      setTimeout(() => setCopiato(false), 2500)
    } catch {
      // fallback: seleziona il testo
    }
  }

  return (
    <div className="rounded-xl border border-black/10 bg-zinc-50 p-5 space-y-4">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-zinc-700">{copy.invitaUnUtente}</h3>
      <p className="text-xs text-zinc-500">
        {mostraCollegamento ? copy.invitaFormHelpEntita : copy.invitaFormHelp}
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-zinc-600 uppercase tracking-wide">{copy.campoRuolo}</label>
          <select
            value={ruoloSelezionato}
            onChange={(e) => {
              setRuoloSelezionato(e.target.value)
              setAssociatoA('')
              setNuovoRivenditore('')
              setOperatoreId('')
              setLink(null)
              setNota(null)
            }}
            className="h-9 rounded-md border border-black/20 bg-white px-3 text-sm text-zinc-900 min-w-[220px]"
          >
            <option value="" disabled>{copy.selezionaRuolo}</option>
            {opzioni.map((op) => (
              <option key={op.value} value={op.value}>{tRuoloInvito(locale, op.value)}</option>
            ))}
          </select>
        </div>
        {mostraCollegamento ? (
          <div className="flex flex-col gap-1 min-w-[240px] flex-1">
            <label className="text-xs font-medium text-zinc-600 uppercase tracking-wide">
              {copy.collegaInvitoA} {tRuolo(locale, parentCategoria!)} ({copy.opzionaleInvito})
            </label>
            <select
              value={associatoA}
              onChange={(e) => {
                setAssociatoA(e.target.value)
                setOperatoreId('')
                setLink(null)
              }}
              className="h-9 rounded-md border border-black/20 bg-white px-3 text-sm text-zinc-900"
            >
              <option value="">{copy.nessunCollegamentoDaAssociare}</option>
              {(parentOptions ?? []).map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </div>
        ) : null}
        {puoCreareRivenditore ? (
          <div className="flex flex-col gap-1 min-w-[220px] flex-1">
            <label className="text-xs font-medium text-zinc-600 uppercase tracking-wide">
              {copy.invitaCreaRivenditore}
            </label>
            <input
              value={nuovoRivenditore}
              onChange={(e) => {
                setNuovoRivenditore(e.target.value)
                setLink(null)
                setNota(null)
              }}
              placeholder={copy.invitaCreaRivenditorePlaceholder}
              className="h-9 rounded-md border border-black/20 bg-white px-3 text-sm text-zinc-900"
            />
          </div>
        ) : null}
        <button
          type="button"
          onClick={handleCrea}
          disabled={loading || !ruoloSelezionato}
          className="h-9 px-4 rounded-md bg-[#060d41] text-white text-sm font-medium hover:bg-[#0a155a] disabled:opacity-60 transition-colors"
        >
          {loading ? copy.generazione : copy.generaLink}
        </button>
      </div>

      {associatoA && !nomeNuovoRivenditore && operatoriPerGenitore ? (
        <div className="flex flex-col gap-1 max-w-xl">
          <label className="text-xs font-medium text-zinc-600 uppercase tracking-wide">
            {etichettaOperatore}
          </label>
          {operatoriDellaSede && operatoriDellaSede.length > 0 ? (
            <select
              value={operatoreId}
              onChange={(e) => {
                setOperatoreId(e.target.value)
                setLink(null)
              }}
              className="h-9 rounded-md border border-black/20 bg-white px-3 text-sm text-zinc-900"
            >
              <option value="">{copy.nessunOperatoreRestaSede}</option>
              {operatoriDellaSede.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          ) : (
            <p className="text-sm text-zinc-600">{nessunOperatore}</p>
          )}
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="multi-uso"
          checked={multiUso}
          onChange={(e) => { setMultiUso(e.target.checked); setLink(null) }}
          className="h-4 w-4 rounded border-zinc-300 accent-[#060d41]"
        />
        <label htmlFor="multi-uso" className="text-xs text-zinc-600">
          {copy.linkPermanente}
        </label>
      </div>

      {error && (
        <p className="text-sm text-red-600">{error}</p>
      )}

      {nota && !error ? (
        <p className="text-sm text-emerald-400">{nota}</p>
      ) : null}

      {link && (
        <div className="space-y-2">
          <label className="text-xs font-medium text-zinc-600 uppercase tracking-wide">{copy.linkInvito}</label>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={link}
              className="flex-1 h-9 rounded-md border border-black/20 bg-white px-3 text-xs text-zinc-700 font-mono"
              onFocus={(e) => e.target.select()}
            />
            <button
              type="button"
              onClick={handleCopia}
              className="h-9 px-3 rounded-md border border-black/20 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-100 transition-colors whitespace-nowrap"
            >
              {copiato ? copy.copiato : copy.copia}
            </button>
          </div>
          <p className="text-xs text-zinc-400">
            {multiUso ? copy.linkPermanenteHint : copy.linkMonousoHint}
          </p>
        </div>
      )}
    </div>
  )
}
