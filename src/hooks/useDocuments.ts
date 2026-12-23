import { useCallback, useEffect, useState } from 'react';
import {
  deleteDocument,
  listDocuments,
  triggerProcessDocument,
  updateDocument,
  uploadDocument,
} from '../services/documentService';
import type { DocumentRecord } from '../types';

export function useDocuments(options?: { search?: string; status?: string; sort?: string }) {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const search = options?.search;
  const status = options?.status;
  const sort = options?.sort;

  const refresh = useCallback(
    async (silent = false) => {
      if (!silent) setError('');
      try {
        const items = await listDocuments({ search, status, sort });
        setDocuments(items);
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Unable to load documents.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [search, status, sort]
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const active = documents.some(
      (d) => d.processingStatus === 'processing' || d.processingStatus === 'uploading'
    );
    if (!active) return;
    const timer = window.setInterval(() => {
      void refresh(true);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [documents, refresh]);

  const upload = useCallback(
    async (file: File, onProgress?: (pct: number) => void) => {
      const created = await uploadDocument(file, onProgress);
      setDocuments((prev) => [created, ...prev]);
      return created;
    },
    []
  );

  const rename = useCallback(async (documentId: string, title: string) => {
    const updated = await updateDocument(documentId, { title });
    setDocuments((prev) => prev.map((d) => (d.documentId === documentId ? updated : d)));
    return updated;
  }, []);

  const toggleFavourite = useCallback(async (doc: DocumentRecord) => {
    const updated = await updateDocument(doc.documentId, { isFavourite: !doc.isFavourite });
    setDocuments((prev) => prev.map((d) => (d.documentId === doc.documentId ? updated : d)));
    return updated;
  }, []);

  const remove = useCallback(async (documentId: string) => {
    await deleteDocument(documentId);
    setDocuments((prev) => prev.filter((d) => d.documentId !== documentId));
  }, []);

  const retry = useCallback(async (documentId: string) => {
    setDocuments((prev) =>
      prev.map((d) =>
        d.documentId === documentId
          ? { ...d, processingStatus: 'processing', processingError: null }
          : d
      )
    );
    await triggerProcessDocument(documentId);
  }, []);

  return {
    documents,
    loading,
    error,
    refresh,
    upload,
    rename,
    toggleFavourite,
    remove,
    retry,
  };
}
