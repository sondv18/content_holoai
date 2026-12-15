// SPDX-License-Identifier: GPL-3.0-or-later
// Schema dữ liệu vào (Zod) và kiểu dữ liệu trả về (DTO) dùng chung cho server và giao diện.
import { z } from 'zod';
import type { BrandKit } from './brand.ts';
import type { MemberRole, SystemRole, ProjectAction } from './roles.ts';
import type { ArticleStatus } from './content.ts';
import type { AiProviderKind } from './ai.ts';
import type { DocNode } from './doc.ts';

const str = (max: number) => z.string().trim().max(max);
const optStr = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));

export interface ApiErrorDto {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

// ---------- xác thực
export const SetupInput = z.object({
  fullName: str(100).min(1),
  username: str(60).min(3).regex(/^[a-zA-Z0-9._@-]+$/, 'Tên đăng nhập chỉ gồm chữ không dấu, số và . _ @ -'),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200),
  setupToken: z.string().max(200).optional(),
});
export const LoginInput = z.object({ username: str(60).min(1), password: z.string().min(1).max(200) });
export const ChangePasswordInput = z.object({ current: z.string().min(1), next: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200) });

export interface MeDto {
  id: string;
  username: string;
  fullName: string;
  role: SystemRole;
  csrfToken: string;
}

// ---------- người dùng
export const UserInput = z.object({
  username: SetupInput.shape.username,
  fullName: str(100).min(1),
  role: z.enum(['admin', 'member']),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200).optional(),
  active: z.boolean().default(true),
});
export interface UserDto {
  id: string;
  username: string;
  fullName: string;
  role: SystemRole;
  active: boolean;
  lastLoginAt: number | null;
  createdAt: number;
}

export const MemberInput = z.object({ userId: z.string().min(1), role: z.enum(['manager', 'editor', 'writer', 'viewer']) });
export interface MemberDto {
  userId: string;
  username: string;
  fullName: string;
  role: MemberRole;
  /** Thành viên kế thừa từ công ty (không sửa ở cấp dự án) */
  inherited: boolean;
}

// ---------- công ty / dự án
export const CompanyInput = z.object({
  name: str(200).min(1, 'Nhập tên công ty'),
  industry: optStr(200),
  website: optStr(300),
  note: optStr(4000),
});
export interface CompanyDto {
  id: string;
  name: string;
  industry: string | null;
  website: string | null;
  note: string | null;
  archived: boolean;
  projectCount: number;
  articleCount: number;
  createdAt: number;
}

export const ProjectInput = z.object({
  companyId: z.string().min(1),
  name: str(200).min(1, 'Nhập tên dự án'),
  description: optStr(4000),
  goal: optStr(2000),
  dueDate: optStr(10),
});
export interface ProjectDto {
  id: string;
  companyId: string;
  companyName: string;
  name: string;
  description: string | null;
  goal: string | null;
  dueDate: string | null;
  archived: boolean;
  articleCount: number;
  /** Vai trò của người đang xem trong dự án (admin hệ thống = manager) */
  myRole: MemberRole;
  can: ProjectAction[];
  createdAt: number;
}

// ---------- Brand Kit
export type BrandScope = 'company' | 'project';

export const RuleInput = z.object({
  kind: z.enum(['banned_word', 'required_phrase', 'instruction']),
  content: str(4000).min(1),
  severity: z.enum(['error', 'warning', 'info']).default('warning'),
  enabled: z.boolean().default(true),
});
export const TermInput = z.object({ term: str(200).min(1), wrong: str(1000).default(''), note: optStr(1000) });
export const SampleInput = z.object({
  title: str(300).min(1),
  contentType: str(40).default('blog_seo'),
  content: z.string().max(60000).min(1),
  note: optStr(2000),
  useForAi: z.boolean().default(true),
});

export interface RuleDto {
  id: string;
  kind: 'banned_word' | 'required_phrase' | 'instruction';
  content: string;
  severity: 'error' | 'warning' | 'info';
  enabled: boolean;
  /** Thuộc cấp nào (dự án hiển thị cả quy tắc kế thừa từ công ty) */
  scope: BrandScope;
}
export interface TermDto {
  id: string;
  term: string;
  wrong: string;
  note: string | null;
  scope: BrandScope;
}
export interface SampleDto {
  id: string;
  title: string;
  contentType: string;
  content: string;
  note: string | null;
  useForAi: boolean;
  scope: BrandScope;
}
export interface BrandBundleDto {
  scope: BrandScope;
  scopeId: string;
  /** Brand Kit riêng của cấp này */
  kit: BrandKit;
  /** Brand Kit cấp công ty (khi đang xem dự án) để hiện chữ mờ "kế thừa" */
  parentKit: BrandKit | null;
  rules: RuleDto[];
  glossary: TermDto[];
  samples: SampleDto[];
}

// ---------- bài viết
export const BriefSchema = z.object({
  goal: z.string().max(2000).default(''),
  audience: z.string().max(2000).default(''),
  angle: z.string().max(2000).default(''),
  mustInclude: z.string().max(4000).default(''),
  notes: z.string().max(4000).default(''),
  targetWords: z.number().int().min(0).max(20000).default(0),
  secondaryKeywords: z.string().max(2000).default(''),
});
export type Brief = z.infer<typeof BriefSchema>;

export const ArticleCreateInput = z.object({
  projectId: z.string().min(1),
  title: str(300).min(1, 'Nhập tiêu đề hoặc chủ đề'),
  contentType: str(40).default('blog_seo'),
  primaryKeyword: optStr(200),
  assigneeId: optStr(60),
  dueDate: optStr(10),
  /** Định hướng điền sẵn (vd. từ kế hoạch nội dung AI) */
  brief: BriefSchema.partial().optional(),
});

/** Tạo nhiều bài một lần (từ kế hoạch nội dung). */
export const ArticleBulkCreateInput = z.object({
  projectId: z.string().min(1),
  items: z.array(ArticleCreateInput.omit({ projectId: true })).min(1).max(50),
});

export const ArticlePatchInput = z.object({
  title: str(300).min(1).optional(),
  contentType: str(40).optional(),
  primaryKeyword: optStr(200).optional(),
  metaTitle: optStr(300).optional(),
  metaDescription: optStr(500).optional(),
  assigneeId: optStr(60).optional(),
  reviewerId: optStr(60).optional(),
  dueDate: optStr(10).optional(),
  brief: BriefSchema.partial().optional(),
  outline: z.string().max(20000).optional(),
  step: z.enum(['brief', 'outline', 'write', 'check', 'export']).optional(),
});

export const ArticleContentInput = z.object({
  doc: z.custom<DocNode>((v) => !!v && typeof v === 'object' && (v as any).type === 'doc', 'Nội dung không hợp lệ'),
  /** Lưu thành một phiên bản có nhãn (vd. "Bản AI") */
  versionLabel: z.string().max(100).optional(),
  /** Phiên bản client đang sửa: để phát hiện hai người cùng sửa */
  baseRevision: z.number().int().optional(),
});

/** Thao tác hàng loạt trên danh sách bài: xóa / đổi trạng thái (nghiệm thu, bỏ nghiệm thu…). */
export const ArticleBulkActionInput = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(500),
  action: z.enum(['delete', 'status']),
  to: z.enum(['idea', 'drafting', 'in_review', 'changes_requested', 'approved', 'delivered', 'accepted', 'archived']).optional(),
  note: z.string().max(2000).optional(),
});

export interface BulkResultDto {
  done: string[];
  failed: { id: string; title: string; message: string }[];
}

/** Báo cáo năng suất: một dòng = một nhân viên (người viết được giao) hoặc một dự án. */
export interface ReportRowDto {
  key: string;
  label: string;
  /** Bài mới tạo trong kỳ */
  created: number;
  /** Bài gửi duyệt / được duyệt / nghiệm thu trong kỳ */
  submitted: number;
  approved: number;
  accepted: number;
  /** Tổng số chữ các bài nghiệm thu trong kỳ */
  acceptedWords: number;
  /** Hiện tại: bài đang làm, trong đó quá hạn */
  open: number;
  overdue: number;
  aiCalls: number;
  aiCost: number;
}

export interface ReportTrendDto {
  start: number;
  end: number;
  created: number;
  submitted: number;
  approved: number;
  accepted: number;
}

export interface ReportDto {
  rows: ReportRowDto[];
  trend: ReportTrendDto[];
  /** Người xem có quyền xem chi phí AI */
  showCost: boolean;
}

export const TransitionInput = z.object({
  to: z.enum(['idea', 'drafting', 'in_review', 'changes_requested', 'approved', 'delivered', 'accepted', 'archived']),
  note: z.string().max(2000).optional(),
});

export interface ArticleListItemDto {
  id: string;
  projectId: string;
  projectName: string;
  companyName: string;
  title: string;
  contentType: string;
  status: ArticleStatus;
  step: string;
  primaryKeyword: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  dueDate: string | null;
  wordCount: number;
  updatedAt: number;
  /** Bài do AI tự động viết (cần người đọc kỹ khi duyệt) */
  aiAuto: boolean;
  /** Việc AI tự động gần nhất của bài (đang chờ / đang chạy / lỗi), null khi không có hoặc đã xong */
  aiJob: AiJobBrief | null;
}

/** Đến đâu thì AI tự động dừng. */
export const AI_AUTO_UNTIL = ['outline', 'draft'] as const;
export type AiAutoUntil = (typeof AI_AUTO_UNTIL)[number];
export type AiJobStatus = 'queued' | 'running' | 'paused' | 'done' | 'failed' | 'canceled';
/** Các chặng của AI tự động */
export type AiJobStage = 'outline' | 'write' | 'fix' | 'meta' | 'finish';

export interface AiJobBrief {
  id: string;
  status: AiJobStatus;
  stage: AiJobStage | null;
  until: AiAutoUntil;
  /** vd. "Viết mục 3/7" */
  progress: string | null;
  error: string | null;
}

export interface AiJobDto extends AiJobBrief {
  batchId: string;
  articleId: string;
  articleTitle: string;
  projectId: string;
  userName: string | null;
  createdAt: number;
  finishedAt: number | null;
}

export const AiJobCreateInput = z.object({
  articleIds: z.array(z.string().min(1).max(64)).min(1).max(50),
  until: z.enum(AI_AUTO_UNTIL),
  providerId: z.string().optional(),
  model: z.string().max(200).optional(),
});

export const AiAutoSettingsSchema = z.object({
  /** Tối đa số bài AI tự động mỗi người mỗi ngày (0 = không giới hạn) */
  dailyLimit: z.number().int().min(0).max(1000).default(30),
  /** Số bài AI viết cùng lúc */
  concurrency: z.number().int().min(1).max(5).default(2),
});
export type AiAutoSettings = z.infer<typeof AiAutoSettingsSchema>;

export interface ArticleDto extends ArticleListItemDto {
  companyId: string;
  metaTitle: string | null;
  metaDescription: string | null;
  reviewerId: string | null;
  brief: Brief;
  outline: string;
  doc: DocNode;
  revision: number;
  can: ProjectAction[];
  createdAt: number;
}

export interface VersionDto {
  id: string;
  label: string | null;
  wordCount: number;
  createdBy: string | null;
  createdAt: number;
}

// ---------- AI
export const AiProviderInput = z.object({
  kind: z.enum(['openai', 'gemini', 'openai_compatible']),
  name: str(100).min(1),
  /** Bỏ trống khi sửa = giữ key cũ */
  apiKey: z.string().trim().max(500).optional(),
  baseUrl: optStr(300),
  defaultModel: str(200).min(1, 'Chọn hoặc nhập model'),
  /** Model rẻ cho các bước phụ (gợi ý tiêu đề, meta) */
  fastModel: optStr(200),
  /** Model khác cho người viết chọn khi viết bài */
  extraModels: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  enabled: z.boolean().default(true),
  isDefault: z.boolean().default(false),
  /** Giá USD cho 1 triệu token (để ước tính chi phí) */
  priceIn: z.number().min(0).max(1000).default(0),
  priceOut: z.number().min(0).max(1000).default(0),
});
export interface AiProviderDto {
  id: string;
  kind: AiProviderKind;
  name: string;
  keyHint: string | null;
  /** Dùng được để viết: đã có key, hoặc AI nội bộ không cần key (Ollama trên máy) */
  usable: boolean;
  baseUrl: string | null;
  defaultModel: string;
  fastModel: string | null;
  /** Model khác người viết được chọn (ngoài model chính + model nhanh) */
  extraModels: string[];
  /** Mọi model người viết được chọn: model chính, model nhanh, model khác (không trùng) */
  models: string[];
  enabled: boolean;
  isDefault: boolean;
  priceIn: number;
  priceOut: number;
}

export const AiRunInput = z.object({
  task: z.enum(['titles', 'outline', 'write_all', 'write_section', 'rewrite', 'meta', 'review', 'brand_from_samples', 'plan', 'fix']),
  articleId: z.string().optional(),
  /** Cho brand_from_samples */
  scope: z.enum(['company', 'project']).optional(),
  scopeId: z.string().optional(),
  providerId: z.string().optional(),
  model: z.string().max(200).optional(),
  /** Đoạn đang chọn (rewrite) hoặc tiêu đề mục (write_section) */
  selection: z.string().max(30000).optional(),
  instruction: z.string().max(4000).optional(),
  /** Cho plan: số bài cần đề xuất, loại nội dung (trống = AI tự chọn) */
  count: z.number().int().min(1).max(50).optional(),
  contentType: z.string().max(40).optional(),
});

export interface UsageRowDto {
  key: string;
  label: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cost: number;
}
