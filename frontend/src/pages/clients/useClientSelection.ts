import { useState } from 'react';

import type { ClientRecord } from '@/hooks/useClients';

// Store selection independently of the server-paged list. Export resolves the
// corresponding records on demand, since off-page records may have changed.
export function useClientSelection(pageRows: Map<string, ClientRecord>) {
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);

  function selectPage(checked: boolean) {
    setSelectedRowKeys((prev) => {
      if (!checked) return prev.filter((email) => !pageRows.has(email));
      return [...new Set([...prev, ...pageRows.keys()])];
    });
  }

  const selected = new Set(selectedRowKeys);
  let selectedOnPage = 0;
  for (const email of pageRows.keys()) if (selected.has(email)) selectedOnPage++;
  const pageAllSelected = pageRows.size > 0 && selectedOnPage === pageRows.size;
  const pageSomeSelected = selectedOnPage > 0 && !pageAllSelected;

  return { selectedRowKeys, setSelectedRowKeys, selectPage, pageAllSelected, pageSomeSelected };
}
