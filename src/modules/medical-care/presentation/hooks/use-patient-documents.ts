import { useCallback, useEffect, useRef, useState } from 'react';

import { getApiErrorMessage, normalizeApiError } from '@/src/core/domain/errors';
import type { ClinicalDocument } from '@/src/modules/medical-care/domain/clinical-document';
import { documentsGateway } from '@/src/modules/medical-care/application/ports/documents-port';

export const DOCUMENTS_PAGE_SIZE = 20;

/** Mensaje para el usuario. Un 403 significa que no tiene acceso a los documentos de este paciente. */
export function documentsErrorMessage(cause: unknown): string {
  if (normalizeApiError(cause).status === 403) {
    return 'No tienes acceso a los documentos de este paciente.';
  }
  return getApiErrorMessage(cause, 'No se pudieron cargar los documentos.');
}

type LoadMode = 'initial' | 'refresh' | 'more';

/**
 * Lista paginada de documentos del paciente. Al cambiar de paciente descarta lo anterior y
 * ignora respuestas que lleguen tarde.
 */
export function usePatientDocuments(patientId: string | null) {
  const [items, setItems] = useState<ClinicalDocument[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(Boolean(patientId));
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestToken = useRef(0);

  const load = useCallback(
    async (mode: LoadMode, nextPage: number) => {
      if (!patientId) return;
      const current = ++requestToken.current;
      setError(null);
      if (mode === 'more') setLoadingMore(true);
      else if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);

      try {
        const result = await documentsGateway().getDocuments(patientId, nextPage, DOCUMENTS_PAGE_SIZE);
        if (current !== requestToken.current) return;
        setTotal(result.total);
        setPage(nextPage);
        setItems((previous) => (mode === 'more' ? [...previous, ...result.items] : result.items));
      } catch (cause) {
        if (current !== requestToken.current) return;
        setError(documentsErrorMessage(cause));
      } finally {
        if (current === requestToken.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [patientId],
  );

  useEffect(() => {
    setItems([]);
    setTotal(0);
    setPage(0);
    setError(null);
    setLoading(Boolean(patientId));
    if (patientId) void load('initial', 1);
    return () => {
      requestToken.current += 1;
    };
  }, [patientId, load]);

  const refresh = useCallback(() => load('refresh', 1), [load]);

  const loadMore = useCallback(() => {
    if (loading || loadingMore || refreshing || page === 0 || items.length >= total) return;
    void load('more', page + 1);
  }, [items.length, load, loading, loadingMore, page, refreshing, total]);

  /** Reintenta desde la primera página: vacía la lista si aún no había resultados. */
  const retry = useCallback(
    () => load(items.length === 0 ? 'initial' : 'refresh', 1),
    [items.length, load],
  );

  return {
    items,
    total,
    hasMore: items.length < total,
    loading,
    refreshing,
    loadingMore,
    error,
    refresh,
    loadMore,
    retry,
  };
}
