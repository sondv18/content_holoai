// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MEMBER_ROLES, ROLE_LABELS, type MemberDto, type MemberRole, type UserDto } from '@ch/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Card, Select } from './ui.tsx';

export function MembersPanel({ scope, scopeId, canManage }: { scope: 'company' | 'project'; scopeId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const key = ['members', scope, scopeId];
  const members = useQuery({ queryKey: key, queryFn: () => api.get<MemberDto[]>(`/members/${scope}/${scopeId}`) });
  const users = useQuery({ queryKey: ['users'], queryFn: () => api.get<UserDto[]>('/users'), enabled: canManage });
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<MemberRole>('writer');

  const set = async (uid: string, r: MemberRole) => {
    try {
      await api.put(`/members/${scope}/${scopeId}`, { userId: uid, role: r });
      await qc.invalidateQueries({ queryKey: key });
      toast(t('Đã lưu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const remove = async (uid: string) => {
    try {
      await api.del(`/members/${scope}/${scopeId}/${uid}`);
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const existing = new Set((members.data ?? []).filter((m) => !m.inherited).map((m) => m.userId));
  const candidates = (users.data ?? []).filter((u) => u.active && u.role === 'member' && !existing.has(u.id));

  return (
    <Card title={t('Thành viên')}>
      <p className="mb-3 text-sm text-slate-500">
        {scope === 'company'
          ? t('Thành viên công ty làm việc được trên mọi dự án của công ty. Quản trị hệ thống luôn có toàn quyền.')
          : t('Thêm người vào riêng dự án này. Thành viên của công ty (ghi "từ công ty") đã có quyền sẵn.')}
      </p>
      <div className="divide-y divide-slate-100">
        {(members.data ?? []).map((m) => (
          <div key={m.userId + String(m.inherited)} className="flex flex-wrap items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{m.fullName}</div>
              <div className="text-xs text-slate-500">@{m.username}</div>
            </div>
            {m.inherited && <Badge>{t('từ công ty')}</Badge>}
            {canManage && !m.inherited ? (
              <>
                <Select className="h-8 w-40" value={m.role} onChange={(e) => set(m.userId, e.target.value as MemberRole)}>
                  {MEMBER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {t(ROLE_LABELS[r])}
                    </option>
                  ))}
                </Select>
                <Button size="sm" variant="ghost" onClick={() => remove(m.userId)}>
                  {t('Bỏ')}
                </Button>
              </>
            ) : (
              <Badge color="brand">{t(ROLE_LABELS[m.role])}</Badge>
            )}
          </div>
        ))}
        {members.data?.length === 0 && <div className="py-3 text-sm text-slate-500">{t('Chưa có thành viên')}</div>}
      </div>
      {canManage && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <Select className="w-56" value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">{candidates.length ? t('Chọn người…') : t('Không còn ai để thêm (tạo người dùng trong Cài đặt)')}</option>
            {candidates.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName} (@{u.username})
              </option>
            ))}
          </Select>
          <Select className="w-40" value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
            {MEMBER_ROLES.map((r) => (
              <option key={r} value={r}>
                {t(ROLE_LABELS[r])}
              </option>
            ))}
          </Select>
          <Button
            disabled={!userId}
            onClick={async () => {
              await set(userId, role);
              setUserId('');
            }}
          >
            {t('Thêm')}
          </Button>
        </div>
      )}
    </Card>
  );
}
