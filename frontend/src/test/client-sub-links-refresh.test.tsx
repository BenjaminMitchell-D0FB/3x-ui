import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';

import SubLinksModal from '@/pages/clients/SubLinksModal';
import { HttpUtil, Msg } from '@/utils';
import { renderWithProviders } from './test-utils';

const emails = ['alice@example.test', 'bob@example.test'];

function renderLinks() {
  renderWithProviders(
    <SubLinksModal
      open
      emails={emails}
      refreshFromServer
      subSettings={{
        enable: true,
        subURI: 'https://panel.example.test/sub/',
        subJsonEnable: true,
        subJsonURI: 'https://panel.example.test/json/',
      }}
      onOpenChange={() => {}}
    />,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('copies refreshed links for both pages and omits a deleted client after revalidation', async () => {
  const post = vi.spyOn(HttpUtil, 'post');
  post
    .mockResolvedValueOnce(new Msg(true, '', { [emails[0]]: 'old', [emails[1]]: 'bob' }))
    .mockResolvedValueOnce(new Msg(true, '', { [emails[0]]: 'replacement' }));
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  vi.stubGlobal('ClipboardItem', undefined);

  renderLinks();
  await screen.findByText('https://panel.example.test/sub/old');
  expect(screen.getByText('https://panel.example.test/sub/bob')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Copy all' }));
  await waitFor(() => {
    expect(writeText).toHaveBeenCalledWith(
      'alice@example.test\thttps://panel.example.test/sub/replacement\thttps://panel.example.test/json/replacement',
    );
  });
  expect(post).toHaveBeenNthCalledWith(
    2,
    '/panel/api/clients/subscriptionIds',
    { emails },
    expect.anything(),
  );
  expect(screen.queryByText('https://panel.example.test/sub/old')).toBeNull();
  expect(
    screen.getByText('1 selected client(s) no longer have a subscription link.'),
  ).not.toBeNull();
});

it('blocks stale exports when the lookup fails and allows retry', async () => {
  const post = vi.spyOn(HttpUtil, 'post');
  post
    .mockResolvedValueOnce(new Msg(true, '', { [emails[0]]: 'old', [emails[1]]: 'bob' }))
    .mockResolvedValueOnce(new Msg(false, 'offline', null))
    .mockResolvedValueOnce(new Msg(true, '', { [emails[0]]: 'new', [emails[1]]: 'bob' }));

  renderLinks();
  await screen.findByText('https://panel.example.test/sub/old');
  fireEvent.click(screen.getByRole('button', { name: 'Download' }));
  await screen.findByText('Could not load the latest subscription links.');
  expect((screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  expect(screen.queryByText('https://panel.example.test/sub/old')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByText('https://panel.example.test/sub/new');
  expect((screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement).disabled).toBe(
    false,
  );
});

it('downloads current links for the whole selection, in selection order', async () => {
  vi.spyOn(HttpUtil, 'post')
    .mockResolvedValueOnce(new Msg(true, '', { [emails[0]]: 'old', [emails[1]]: 'bob' }))
    .mockResolvedValueOnce(new Msg(true, '', { [emails[1]]: 'bob', [emails[0]]: 'new' }));
  const createObjectURL = vi.fn().mockReturnValue('blob:subscription-links');
  class DownloadURL extends URL {
    static createObjectURL = createObjectURL;
    static revokeObjectURL = vi.fn();
  }
  vi.stubGlobal('URL', DownloadURL);
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  renderLinks();
  await screen.findByText('https://panel.example.test/sub/old');
  fireEvent.click(screen.getByRole('button', { name: 'Download' }));
  await waitFor(() => expect(click).toHaveBeenCalledOnce());
  const contents = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(createObjectURL.mock.calls[0][0]);
  });
  expect(contents.split('\n')).toEqual([
    'alice@example.test\thttps://panel.example.test/sub/new\thttps://panel.example.test/json/new',
    'bob@example.test\thttps://panel.example.test/sub/bob\thttps://panel.example.test/json/bob',
  ]);
});
