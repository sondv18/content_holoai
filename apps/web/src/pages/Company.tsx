// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderKanban } from 'lucide-react';
import type { CompanyDto, MemberRole, ProjectDto } from '@ch/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { BrandKitEditor } from '../components/BrandKitEditor.tsx';
import { MembersPanel } from '../components/MembersPanel.tsx';
import { Button, Empty, Field, Input, Loading, Modal, PageHeader, Tabs, Textarea } from '../components/ui.tsx';

export function CompanyDialog({ company, onClose, onSaved }: { company?: CompanyDto; onClose: () => void; onSaved?: (c: CompanyDto) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: company?.name ?? '', industry: company?.industry ?? '', website: company?.website ?? '', note: company?.note ?? '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const c = company ? await api.put<CompanyDto>(`/companies/${company.id}`, f) : await api.post<CompanyDto>('/companies', f);
      await qc.invalidateQueries({ queryKey: ['companies'] });
      await qc.invalidateQueries({ queryKey: ['company', c.id] });
      toast(t('Đã lưu'));
      onSaved?.(c);
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={company ? t('Sửa công ty') : t('Thêm công ty')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={save} loading={busy} disabled={!f.name.trim()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={t('Tên công ty / thương hiệu')}>
          <Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label={t('Lĩnh vực')}>
          <Input value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })} placeholder={t('vd. Mỹ phẩm, Bất động sản, Giáo dục…')} />
        </Field>
        <Field label="Website">
          <Input value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} />
        </Field>
        <Field label={t('Ghi chú')}>
          <Textarea rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

export function ProjectDialog({ companyId, project, onClose, onSaved }: { companyId: string; project?: ProjectDto; onClose: () => void; onSaved?: (p: ProjectDto) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: project?.name ?? '', description: project?.description ?? '', goal: project?.goal ?? '', dueDate: project?.dueDate ?? '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const p = project ? await api.put<ProjectDto>(`/projects/${project.id}`, f) : await api.post<ProjectDto>('/projects', { ...f, companyId });
      await qc.invalidateQueries({ queryKey: ['projects'] });
      await qc.invalidateQueries({ queryKey: ['project', p.id] });
      toast(t('Đã lưu'));
      onSaved?.(p);
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={project ? t('Sửa dự án') : t('Dự án mới')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={save} loading={busy} disabled={!f.name.trim()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={t('Tên dự án')}>
          <Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t('vd. Blog SEO quý 1, Fanpage tháng 3…')} />
        </Field>
        <Field label={t('Mô tả')}>
          <Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <Field label={t('Mục tiêu')}>
          <Textarea rows={2} value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })} />
        </Field>
        <Field label={t('Hạn hoàn thành')}>
          <Input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

export default function Company() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const isAdmin = useApp((s) => s.isAdmin)();
  const [tab, setTab] = useState<'projects' | 'brand' | 'members'>('projects');
  const [edit, setEdit] = useState(false);
  const [newProject, setNewProject] = useState(false);
  const c = useQuery({ queryKey: ['company', id], queryFn: () => api.get<CompanyDto & { myRole: MemberRole }>(`/companies/${id}`) });
  const projects = useQuery({ queryKey: ['projects', 'company', id], queryFn: () => api.get<ProjectDto[]>(`/projects?companyId=${id}`) });
  if (c.error) return <Empty title={errMsg(c.error)} />;
  if (!c.data) return <Loading />;
  const canEdit = isAdmin || ['manager', 'editor'].includes(c.data.myRole);
  const canManage = isAdmin || c.data.myRole === 'manager';
  return (
    <div>
      <PageHeader
        back={
          <Link className="text-brand-700 hover:underline" to="/companies">
            ← {t('Công ty & dự án')}
          </Link>
        }
        title={c.data.name}
        subtitle={[c.data.industry, c.data.website].filter(Boolean).join(' · ')}
        actions={
          <>
            {canEdit && (
              <Button variant="outline" onClick={() => setEdit(true)}>
                {t('Sửa')}
              </Button>
            )}
            {canManage && <Button onClick={() => setNewProject(true)}>{t('+ Dự án mới')}</Button>}
          </>
        }
      />
      <div data-tour="company-tabs">
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'projects', label: t('Dự án') },
          { id: 'brand', label: t('Brand Kit (giọng văn, quy tắc, bài mẫu)') },
          { id: 'members', label: t('Thành viên') },
        ]}
      />
      </div>
      {tab === 'projects' &&
        (!projects.data ? (
          <Loading />
        ) : projects.data.length === 0 ? (
          <Empty icon={<FolderKanban size={32} />} title={t('Chưa có dự án')}>
            {t('Dự án gom các bài viết theo chiến dịch hoặc kênh, ví dụ Blog SEO, Fanpage. Nên khai báo Brand Kit của công ty trước.')}
          </Empty>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2" data-tour="company-projects">
            {projects.data.map((p) => (
              <Link key={p.id} to={`/projects/${p.id}`} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-300">
                <div className="font-semibold text-slate-900">{p.name}</div>
                {p.description && <div className="mt-1 line-clamp-2 text-sm text-slate-500">{p.description}</div>}
                <div className="mt-2 flex gap-4 text-sm text-slate-600">
                  <span>
                    <b>{p.articleCount}</b> {t('bài viết')}
                  </span>
                  {p.dueDate && (
                    <span>
                      {t('Hạn')} {fmtDate(p.dueDate)}
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        ))}
      {tab === 'brand' && (
        <div data-tour="brand-kit">
          <BrandKitEditor scope="company" scopeId={id} canEdit={canEdit} />
        </div>
      )}
      {tab === 'members' && <MembersPanel scope="company" scopeId={id} canManage={canManage} />}
      {edit && <CompanyDialog company={c.data} onClose={() => setEdit(false)} />}
      {newProject && <ProjectDialog companyId={id} onClose={() => setNewProject(false)} onSaved={(p) => nav(`/projects/${p.id}`)} />}
    </div>
  );
}
