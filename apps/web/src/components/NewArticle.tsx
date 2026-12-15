// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CONTENT_TYPES, type ArticleDto, type ProjectDto } from '@ch/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { Button, Field, Input, Modal, Select } from './ui.tsx';

export function NewArticleButton({ projectId, label }: { projectId?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{label ?? t('+ Bài viết mới')}</Button>
      {open && <NewArticleDialog projectId={projectId} onClose={() => setOpen(false)} />}
    </>
  );
}

function NewArticleDialog({ projectId, onClose }: { projectId?: string; onClose: () => void }) {
  const nav = useNavigate();
  const projects = useQuery({ queryKey: ['projects', 'all'], queryFn: () => api.get<ProjectDto[]>('/projects') });
  const writable = (projects.data ?? []).filter((p) => p.can.includes('write'));
  const [f, setF] = useState({ projectId: projectId ?? '', title: '', contentType: 'blog_seo', primaryKeyword: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pid = f.projectId || writable[0]?.id || '';
  const submit = async () => {
    setBusy(true);
    setErr('');
    try {
      const a = await api.post<ArticleDto>('/articles', { ...f, projectId: pid });
      nav(`/articles/${a.id}`);
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Bài viết mới')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={submit} loading={busy} disabled={!pid || !f.title.trim()}>
            {t('Tạo và bắt đầu viết')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {!projectId && (
          <Field label={t('Dự án')}>
            <Select value={pid} onChange={(e) => setF({ ...f, projectId: e.target.value })}>
              {writable.length === 0 && <option value="">{t('Chưa có dự án nào')}</option>}
              {writable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.companyName} / {p.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t('Chủ đề / tiêu đề dự kiến')}>
          <Input autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && pid && f.title.trim() && submit()} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Loại nội dung')}>
            <Select value={f.contentType} onChange={(e) => setF({ ...f, contentType: e.target.value })}>
              {CONTENT_TYPES.map((c) => (
                <option key={c.id} value={c.id}>
                  {t(c.name)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Từ khóa chính')} hint={t('Không bắt buộc')}>
            <Input value={f.primaryKeyword} onChange={(e) => setF({ ...f, primaryKeyword: e.target.value })} />
          </Field>
        </div>
        {err && <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
      </div>
    </Modal>
  );
}
