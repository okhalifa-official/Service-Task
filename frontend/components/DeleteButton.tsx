'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getErrorMessage } from '@/lib/api';
import { deletedSchema } from '@/lib/types';

interface DeleteButtonProps {
  path: string; // e.g. /courses/3
  label: string; // used in the confirmation prompt
  redirectTo?: string; // where to go after deleting (detail pages)
}

export default function DeleteButton({ path, label, redirectTo }: DeleteButtonProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete(): Promise<void> {
    if (!confirm(`Delete ${label}?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api(path, deletedSchema, { method: 'DELETE' });
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch (error: unknown) {
      setError(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="danger" onClick={handleDelete} disabled={busy}>
        {busy ? 'Deleting...' : 'Delete'}
      </button>
      {error && <span className="field-error" role="alert">{error}</span>}
    </>
  );
}
