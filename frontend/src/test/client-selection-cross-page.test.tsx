import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import type { ClientRecord } from '@/hooks/useClients';
import { useClientSelection } from '@/pages/clients/useClientSelection';

function page(...clients: Array<Pick<ClientRecord, 'email' | 'subId'>>) {
  return new Map(clients.map((c) => [c.email, c as ClientRecord]));
}

// #7357: a client ticked on page 1 vanished from Subscription Links opened on page 2.
it('keeps the selected emails when the visible page changes', () => {
  const { result, rerender } = renderHook(({ rows }) => useClientSelection(rows), {
    initialProps: { rows: page({ email: 'alice', subId: 'sub-a' }) },
  });

  act(() => result.current.setSelectedRowKeys(['alice']));
  rerender({ rows: page({ email: 'bob', subId: 'sub-b' }) });
  act(() => result.current.setSelectedRowKeys((prev) => [...prev, 'bob']));

  expect(result.current.selectedRowKeys).toEqual(['alice', 'bob']);
});

// While the list loads, useClients hands back a fresh empty array every render.
it('settles when the page rows are rebuilt on every render', () => {
  const { result, rerender } = renderHook(() => useClientSelection(new Map()));
  rerender();
  expect(result.current.selectedRowKeys).toEqual([]);
});

it('selects and clears only the visible page, keeping other pages picks', () => {
  const { result, rerender } = renderHook(({ rows }) => useClientSelection(rows), {
    initialProps: { rows: page({ email: 'alice', subId: 'a' }, { email: 'amy', subId: 'm' }) },
  });

  act(() => result.current.setSelectedRowKeys(['alice', 'amy']));
  rerender({ rows: page({ email: 'bob', subId: 'b' }, { email: 'bea', subId: 'e' }) });
  expect([result.current.pageAllSelected, result.current.pageSomeSelected]).toEqual([false, false]);

  act(() => result.current.selectPage(true));
  expect(result.current.selectedRowKeys).toEqual(['alice', 'amy', 'bob', 'bea']);
  expect(result.current.pageAllSelected).toBe(true);

  act(() => result.current.selectPage(false));
  expect(result.current.selectedRowKeys).toEqual(['alice', 'amy']);
});
