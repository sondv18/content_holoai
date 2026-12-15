// SPDX-License-Identifier: GPL-3.0-or-later
// Brand Kit, quy tắc, thuật ngữ, bài mẫu theo công ty / dự án. Dự án kế thừa công ty.
import type { z } from 'zod';
import {
  BrandKitSchema,
  mergeBrand,
  type BrandBundleDto,
  type BrandKit,
  type BrandScope,
  type RuleDto,
  type RuleInput,
  type SampleDto,
  type SampleInput,
  type TermDto,
  type TermInput,
} from '@ch/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requireCompany, requireProject } from './access.ts';

function requireScope(ctx: AppContext, actor: Actor, scope: BrandScope, id: string, write: boolean): { companyId: string } {
  if (scope === 'company') {
    requireCompany(ctx, actor, id, write ? 'edit_brand' : 'view');
    return { companyId: id };
  }
  const { project } = requireProject(ctx, actor, id, write ? 'edit_brand' : 'view');
  return { companyId: project.company_id };
}

function readKit(ctx: AppContext, scope: BrandScope, id: string): BrandKit {
  const r = ctx.db.get<Row>('SELECT data_json FROM brand_kits WHERE scope = ? AND scope_id = ?', scope, id);
  return BrandKitSchema.parse(r ? JSON.parse(r.data_json) : {});
}

const ruleDto = (r: Row): RuleDto => ({ id: r.id, kind: r.kind, content: r.content, severity: r.severity, enabled: !!r.enabled, scope: r.scope });
const termDto = (r: Row): TermDto => ({ id: r.id, term: r.term, wrong: r.wrong, note: r.note, scope: r.scope });
const sampleDto = (r: Row): SampleDto => ({
  id: r.id,
  title: r.title,
  contentType: r.content_type,
  content: r.content,
  note: r.note,
  useForAi: !!r.use_for_ai,
  scope: r.scope,
});

/** Bản ghi của cấp hiện tại và (với dự án) của công ty cha. */
function scopedRows(ctx: AppContext, table: string, scope: BrandScope, id: string, companyId: string, order: string): Row[] {
  if (scope === 'company') return ctx.db.all<Row>(`SELECT * FROM ${table} WHERE scope = 'company' AND scope_id = ? ORDER BY ${order}`, id);
  return ctx.db.all<Row>(
    `SELECT * FROM ${table} WHERE (scope = 'company' AND scope_id = ?) OR (scope = 'project' AND scope_id = ?) ORDER BY scope, ${order}`,
    companyId,
    id,
  );
}

export function getBundle(ctx: AppContext, actor: Actor, scope: BrandScope, id: string): BrandBundleDto {
  const { companyId } = requireScope(ctx, actor, scope, id, false);
  return {
    scope,
    scopeId: id,
    kit: readKit(ctx, scope, id),
    parentKit: scope === 'project' ? readKit(ctx, 'company', companyId) : null,
    rules: scopedRows(ctx, 'brand_rules', scope, id, companyId, 'created_at').map(ruleDto),
    glossary: scopedRows(ctx, 'brand_terms', scope, id, companyId, 'term COLLATE NOCASE').map(termDto),
    samples: scopedRows(ctx, 'brand_samples', scope, id, companyId, 'created_at DESC').map(sampleDto),
  };
}

export function saveKit(ctx: AppContext, actor: Actor, scope: BrandScope, id: string, kit: unknown): BrandKit {
  requireScope(ctx, actor, scope, id, true);
  const data = BrandKitSchema.parse(kit);
  ctx.db.tx(() => {
    ctx.db.run(
      `INSERT INTO brand_kits(scope, scope_id, data_json, updated_by, updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT(scope, scope_id) DO UPDATE SET data_json = excluded.data_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      scope,
      id,
      JSON.stringify(data),
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, 'brand.save', scope, id);
  });
  return data;
}

// ---------- quy tắc / thuật ngữ / bài mẫu: CRUD chung
type Kind = 'rule' | 'term' | 'sample';
const TABLE: Record<Kind, string> = { rule: 'brand_rules', term: 'brand_terms', sample: 'brand_samples' };

function ownerOf(ctx: AppContext, kind: Kind, itemId: string): { scope: BrandScope; scope_id: string } {
  const r = ctx.db.get<Row>(`SELECT scope, scope_id FROM ${TABLE[kind]} WHERE id = ?`, itemId);
  if (!r) throw notFound();
  return r as any;
}

export function addRule(ctx: AppContext, actor: Actor, scope: BrandScope, id: string, i: z.infer<typeof RuleInput>): RuleDto {
  requireScope(ctx, actor, scope, id, true);
  const rid = uuidv7();
  ctx.db.run(
    'INSERT INTO brand_rules(id, scope, scope_id, kind, content, severity, enabled, created_at) VALUES (?,?,?,?,?,?,?,?)',
    rid,
    scope,
    id,
    i.kind,
    i.content,
    i.severity,
    i.enabled,
    ctx.now(),
  );
  return ruleDto(ctx.db.get<Row>('SELECT * FROM brand_rules WHERE id = ?', rid)!);
}
export function updateRule(ctx: AppContext, actor: Actor, ruleId: string, i: z.infer<typeof RuleInput>): void {
  const o = ownerOf(ctx, 'rule', ruleId);
  requireScope(ctx, actor, o.scope, o.scope_id, true);
  ctx.db.run('UPDATE brand_rules SET kind = ?, content = ?, severity = ?, enabled = ? WHERE id = ?', i.kind, i.content, i.severity, i.enabled, ruleId);
}

export function addTerm(ctx: AppContext, actor: Actor, scope: BrandScope, id: string, i: z.infer<typeof TermInput>): TermDto {
  requireScope(ctx, actor, scope, id, true);
  const tid = uuidv7();
  ctx.db.run('INSERT INTO brand_terms(id, scope, scope_id, term, wrong, note, created_at) VALUES (?,?,?,?,?,?,?)', tid, scope, id, i.term, i.wrong, i.note, ctx.now());
  return termDto(ctx.db.get<Row>('SELECT * FROM brand_terms WHERE id = ?', tid)!);
}
export function updateTerm(ctx: AppContext, actor: Actor, termId: string, i: z.infer<typeof TermInput>): void {
  const o = ownerOf(ctx, 'term', termId);
  requireScope(ctx, actor, o.scope, o.scope_id, true);
  ctx.db.run('UPDATE brand_terms SET term = ?, wrong = ?, note = ? WHERE id = ?', i.term, i.wrong, i.note, termId);
}

export function addSample(ctx: AppContext, actor: Actor, scope: BrandScope, id: string, i: z.infer<typeof SampleInput>): SampleDto {
  requireScope(ctx, actor, scope, id, true);
  const sid = uuidv7();
  const now = ctx.now();
  ctx.db.run(
    'INSERT INTO brand_samples(id, scope, scope_id, title, content_type, content, note, use_for_ai, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    sid,
    scope,
    id,
    i.title,
    i.contentType,
    i.content,
    i.note,
    i.useForAi,
    now,
    now,
  );
  return sampleDto(ctx.db.get<Row>('SELECT * FROM brand_samples WHERE id = ?', sid)!);
}
export function updateSample(ctx: AppContext, actor: Actor, sampleId: string, i: z.infer<typeof SampleInput>): void {
  const o = ownerOf(ctx, 'sample', sampleId);
  requireScope(ctx, actor, o.scope, o.scope_id, true);
  ctx.db.run(
    'UPDATE brand_samples SET title = ?, content_type = ?, content = ?, note = ?, use_for_ai = ?, updated_at = ? WHERE id = ?',
    i.title,
    i.contentType,
    i.content,
    i.note,
    i.useForAi,
    ctx.now(),
    sampleId,
  );
}

export function deleteBrandItem(ctx: AppContext, actor: Actor, kind: Kind, itemId: string): void {
  const o = ownerOf(ctx, kind, itemId);
  requireScope(ctx, actor, o.scope, o.scope_id, true);
  ctx.db.run(`DELETE FROM ${TABLE[kind]} WHERE id = ?`, itemId);
}

/** Brand Kit đã gộp cho một dự án (dùng cho AI và kiểm tra bài). Không kiểm tra quyền: gọi sau requireProject. */
export function resolvedBrand(ctx: AppContext, projectId: string) {
  const p = ctx.db.get<Row>('SELECT p.company_id, p.name, c.name AS company_name, c.industry FROM projects p JOIN companies c ON c.id = p.company_id WHERE p.id = ?', projectId)!;
  const kit = mergeBrand(readKit(ctx, 'company', p.company_id), readKit(ctx, 'project', projectId));
  const rules = scopedRows(ctx, 'brand_rules', 'project', projectId, p.company_id, 'created_at').map(ruleDto);
  const glossary = scopedRows(ctx, 'brand_terms', 'project', projectId, p.company_id, 'term COLLATE NOCASE').map(termDto);
  const samples = scopedRows(ctx, 'brand_samples', 'project', projectId, p.company_id, 'created_at DESC').map(sampleDto);
  return { companyName: p.company_name as string, industry: p.industry as string | null, projectName: p.name as string, kit, rules, glossary, samples };
}
export type ResolvedBrand = ReturnType<typeof resolvedBrand>;
