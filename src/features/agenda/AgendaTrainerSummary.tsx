import React from 'react';
import type { SessionTrainerCoverage } from './agendaTrainerSummary';
import { nombreTablero } from './GruposTableroAgenda';

export function SessionTrainerCoverageLine({
  coverage,
  publishedGroups = 0,
}: {
  coverage: SessionTrainerCoverage;
  publishedGroups?: number;
}) {
  if (coverage.totalGroups <= 0) return null;

  const trainersComplete = coverage.pendingGroups === 0;
  const published = Math.max(
    0,
    Math.min(coverage.totalGroups, Number(publishedGroups || 0))
  );
  const publicationComplete = published === coverage.totalGroups;

  // 31/12 (Jose): que se lea de un vistazo quién está puesto en el turno y cuántos grupos siguen sin nadie.
  return (
    <>
      <section className={`ag-entrenadores${trainersComplete ? '' : ' is-incompleto'}`} aria-label="Entrenadores asignados">
        <h4>
          Entrenadores asignados
          <small>{coverage.assignedGroups} de {coverage.totalGroups} {coverage.totalGroups === 1 ? 'grupo' : 'grupos'}</small>
        </h4>
        {coverage.trainerNames.length > 0 && (
          <ul>
            {coverage.trainerNames.map((nombre) => (
              <li key={nombre}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                {nombreTablero(nombre)}
              </li>
            ))}
          </ul>
        )}
        {!trainersComplete && (
          <p>{coverage.pendingGroups === 1 ? 'Falta entrenador en 1 grupo' : `Falta entrenador en ${coverage.pendingGroups} grupos`}</p>
        )}
      </section>
      {!publicationComplete && published > 0 && <p className="ag-publicados">{published} de {coverage.totalGroups} grupos publicados</p>}
    </>
  );
}
