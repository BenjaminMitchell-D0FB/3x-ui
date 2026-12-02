import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Modal, Table, Tooltip, Typography, message } from 'antd';
import type { TableColumnType } from 'antd';
import { CopyOutlined, DownloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';

import type { ClientRecord } from '@/hooks/useClients';
import { HttpUtil } from '@/utils';

interface SubSettings {
  enable: boolean;
  subURI: string;
  subJsonURI: string;
  subJsonEnable: boolean;
}

interface SubLinksModalProps {
  open: boolean;
  emails: string[];
  clients?: ClientRecord[];
  refreshFromServer?: boolean;
  subSettings?: SubSettings;
  onOpenChange: (open: boolean) => void;
}

interface Row {
  key: string;
  email: string;
  subId: string;
  link: string;
  jsonLink: string;
}

async function fetchSubscriptionIDs(emails: string[]): Promise<Record<string, string>> {
  const msg = await HttpUtil.post<Record<string, string>>(
    '/panel/api/clients/subscriptionIds',
    { emails },
    { silent: true, headers: { 'Content-Type': 'application/json' } },
  );
  const ids = msg?.obj;
  if (!msg?.success || !ids || typeof ids !== 'object' || Array.isArray(ids)) {
    throw new Error(msg?.msg || 'Failed to load subscription IDs');
  }
  return ids;
}

function linkRows(
  emails: string[],
  ids: Record<string, string | undefined>,
  settings: SubSettings,
): Row[] {
  return emails.flatMap((email) => {
    const subId = Object.hasOwn(ids, email) ? ids[email] : '';
    if (typeof subId !== 'string' || !subId) return [];
    return [
      {
        key: email,
        email,
        subId,
        link: settings.subURI + subId,
        jsonLink: settings.subJsonEnable && settings.subJsonURI ? settings.subJsonURI + subId : '',
      },
    ];
  });
}

export default function SubLinksModal({
  open,
  emails,
  clients,
  refreshFromServer = false,
  subSettings,
  onOpenChange,
}: SubLinksModalProps) {
  const { t } = useTranslation();
  const [messageApi, messageContextHolder] = message.useMessage();

  const enabled = !!subSettings?.enable && !!subSettings?.subURI;
  const jsonEnabled = !!subSettings?.subJsonEnable && !!subSettings?.subJsonURI;
  const subscriptionIDs = useQuery({
    queryKey: ['clients', 'subscriptionIds', emails],
    queryFn: () => fetchSubscriptionIDs(emails),
    enabled: open && enabled && refreshFromServer && emails.length > 0,
    refetchOnMount: 'always',
    staleTime: 0,
    retry: false,
  });
  const loading = refreshFromServer && subscriptionIDs.isFetching;
  const failed = refreshFromServer && subscriptionIDs.isError;

  const rows = useMemo<Row[]>(() => {
    if (!enabled || !subSettings || failed) return [];
    const ids = refreshFromServer
      ? (subscriptionIDs.data ?? {})
      : Object.fromEntries((clients ?? []).map((client) => [client.email, client.subId]));
    return linkRows(emails, ids, subSettings);
  }, [emails, clients, enabled, failed, refreshFromServer, subscriptionIDs.data, subSettings]);

  function allText(links: Row[]) {
    return links
      .map((r) => (jsonEnabled ? `${r.email}\t${r.link}\t${r.jsonLink}` : `${r.email}\t${r.link}`))
      .join('\n');
  }

  async function latestRows() {
    if (!refreshFromServer || !subSettings) return rows;
    const result = await subscriptionIDs.refetch({ throwOnError: true });
    return linkRows(emails, result.data ?? {}, subSettings);
  }

  async function copy(email?: string) {
    try {
      let count = 0;
      function copyText(links: Row[]) {
        const text = email ? links.find((row) => row.email === email)?.link : allText(links);
        if (!text) throw new Error('No subscription links');
        count = links.length;
        return text;
      }
      if (refreshFromServer && typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        // Start the clipboard write during the user gesture, even if the lookup is slow.
        const data = latestRows().then(
          (links) => new Blob([copyText(links)], { type: 'text/plain' }),
        );
        void data.catch(() => {});
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': data })]);
      } else {
        await navigator.clipboard.writeText(
          copyText(refreshFromServer ? await latestRows() : rows),
        );
      }
      messageApi.success(email ? t('copied') : t('pages.clients.subLinksCopiedAll', { count }));
    } catch {
      messageApi.error(t('somethingWentWrong'));
    }
  }

  async function download() {
    let text: string;
    try {
      text = allText(refreshFromServer ? await latestRows() : rows);
      if (!text) throw new Error('No subscription links');
    } catch {
      messageApi.error(t('somethingWentWrong'));
      return;
    }
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    a.href = url;
    a.download = `sub-links-${stamp}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const columns: TableColumnType<Row>[] = [
    {
      title: t('pages.clients.client'),
      dataIndex: 'email',
      key: 'email',
      width: 180,
      ellipsis: true,
    },
    {
      title: t('pages.clients.subLinkColumn'),
      dataIndex: 'link',
      key: 'link',
      ellipsis: true,
      render: (link: string) => (
        <Tooltip title={link} placement="topLeft">
          <Typography.Text copyable={false} ellipsis>
            {link}
          </Typography.Text>
        </Tooltip>
      ),
    },
    {
      title: '',
      key: 'actions',
      width: 64,
      render: (_v, row) => (
        <Button
          size="small"
          type="text"
          aria-label={t('copy')}
          icon={<CopyOutlined aria-hidden />}
          disabled={loading}
          onClick={() => void copy(row.email)}
        />
      ),
    },
  ];

  if (jsonEnabled) {
    columns.splice(2, 0, {
      title: t('pages.clients.subJsonLinkColumn'),
      dataIndex: 'jsonLink',
      key: 'jsonLink',
      ellipsis: true,
      render: (link: string) => (
        <Tooltip title={link} placement="topLeft">
          <Typography.Text copyable={false} ellipsis>
            {link}
          </Typography.Text>
        </Tooltip>
      ),
    });
  }

  return (
    <>
      {messageContextHolder}
      <Modal
        open={open}
        title={t('pages.clients.subLinksTitle', { count: rows.length })}
        width={780}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <Button onClick={() => onOpenChange(false)}>{t('close')}</Button>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                icon={<CopyOutlined aria-hidden />}
                disabled={loading || rows.length === 0}
                onClick={() => void copy()}
              >
                {t('pages.clients.subLinksCopyAll')}
              </Button>
              <Button
                type="primary"
                icon={<DownloadOutlined aria-hidden />}
                disabled={loading || rows.length === 0}
                onClick={() => void download()}
              >
                {t('download')}
              </Button>
            </div>
          </div>
        }
        onCancel={() => onOpenChange(false)}
      >
        {!enabled && (
          <Alert
            type="warning"
            showIcon
            title={t('pages.clients.subLinksDisabled')}
            description={t('pages.clients.subLinksDisabledHint')}
            style={{ marginBottom: 12 }}
          />
        )}
        {failed && (
          <Alert
            type="error"
            showIcon
            title={t('pages.clients.subLinksLoadFailed')}
            action={
              <Button onClick={() => void subscriptionIDs.refetch()}>
                {t('pages.clients.subLinksRetry')}
              </Button>
            }
          />
        )}
        {enabled && !loading && !failed && rows.length === 0 && (
          <Alert
            type="info"
            showIcon
            title={t('pages.clients.subLinksEmpty')}
            style={{ marginBottom: 12 }}
          />
        )}
        {refreshFromServer &&
          !loading &&
          !failed &&
          rows.length > 0 &&
          rows.length < emails.length && (
            <Alert
              type="warning"
              showIcon
              title={t('pages.clients.subLinksMissing', { count: emails.length - rows.length })}
            />
          )}
        {!failed && (loading || rows.length > 0) && (
          <Table<Row>
            loading={loading}
            dataSource={rows}
            columns={columns}
            size="small"
            pagination={false}
            scroll={{ y: 360 }}
          />
        )}
      </Modal>
    </>
  );
}
