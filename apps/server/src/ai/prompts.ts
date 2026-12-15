// SPDX-License-Identifier: GPL-3.0-or-later
// Ghép ngữ cảnh gửi AI: Brand Kit + quy tắc + bài mẫu + brief + nhiệm vụ.
// Ngân sách độ dài: cắt bài mẫu trước, không bao giờ cắt quy tắc.
import { CONTENT_TYPES, contentType, SCALE_LABELS, type AiTask, type Brief } from '@ch/shared';
import type { ResolvedBrand } from '../app/brand.ts';

const SAMPLE_MAX_EACH = 6000;
const SAMPLE_MAX_TOTAL = 15000;
const ARTICLE_MAX = 40000;

function clip(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n) + '\n[…đã cắt bớt…]';
}

const lines = (s: string) =>
  s
    .split(/[\n,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);

export function systemPrompt(b: ResolvedBrand, contentTypeId: string | null, opts: { samples?: boolean } = {}): string {
  const k = b.kit;
  const out: string[] = [];
  out.push(
    `Bạn là copywriter chuyên nghiệp đang viết nội dung cho ${b.companyName}${b.industry ? ` (lĩnh vực: ${b.industry})` : ''}, dự án "${b.projectName}".`,
    'Viết bằng tiếng Việt chuẩn, tự nhiên, đúng chính tả, trừ khi được yêu cầu ngôn ngữ khác. Không bịa số liệu, giải thưởng, trích dẫn hay thông tin về doanh nghiệp; chỗ nào cần số liệu thật thì ghi [cần bổ sung].',
  );

  const voice: string[] = [];
  if (k.voice.trim()) voice.push(k.voice.trim());
  if (k.formality) voice.push(`Mức độ trang trọng: ${SCALE_LABELS.formality[k.formality]}`);
  if (k.expertise) voice.push(`Mức độ chuyên môn: ${SCALE_LABELS.expertise[k.expertise]}`);
  if (k.humor) voice.push(`Sắc thái: ${SCALE_LABELS.humor[k.humor]}`);
  if (k.pronoun.trim()) voice.push(`Xưng hô: ${k.pronoun.trim()}`);
  if (voice.length) out.push('\n# Giọng văn', ...voice.map((v) => `- ${v}`));
  if (k.audience.trim()) out.push('\n# Khách hàng mục tiêu', k.audience.trim());
  if (k.usp.trim()) out.push('\n# Thông điệp chính / điểm khác biệt', k.usp.trim());
  if (k.ctas.trim()) out.push('\n# CTA được phép dùng', k.ctas.trim());

  const rules = b.rules.filter((r) => r.enabled);
  const banned = rules.filter((r) => r.kind === 'banned_word').flatMap((r) => lines(r.content));
  const required = rules.filter((r) => r.kind === 'required_phrase').map((r) => r.content.trim());
  const instr = rules.filter((r) => r.kind === 'instruction').map((r) => r.content.trim());
  if (banned.length || required.length || instr.length || k.disclaimer.trim()) {
    out.push('\n# Quy tắc BẮT BUỘC tuân thủ');
    if (banned.length) out.push(`- TUYỆT ĐỐI không dùng các từ/cụm từ: ${banned.map((w) => `"${w}"`).join(', ')}`);
    for (const r of required) out.push(`- Bài phải có câu: "${r}"`);
    for (const r of instr) out.push(`- ${r}`);
    if (k.disclaimer.trim()) out.push(`- Câu miễn trừ / pháp lý cần có khi phù hợp: ${k.disclaimer.trim()}`);
  }
  if (b.glossary.length) {
    out.push('\n# Thuật ngữ phải viết đúng');
    for (const g of b.glossary) out.push(`- Viết "${g.term}"${g.wrong.trim() ? ` (không viết: ${lines(g.wrong).join(', ')})` : ''}${g.note ? ` — ${g.note}` : ''}`);
  }
  if (k.channelRules.trim()) out.push('\n# Quy tắc định dạng theo kênh', k.channelRules.trim());

  if (opts.samples !== false) {
    const pool = b.samples.filter((s) => s.useForAi);
    const sameType = pool.filter((s) => s.contentType === contentTypeId);
    const chosen = [...sameType, ...pool.filter((s) => s.contentType !== contentTypeId)].slice(0, 3);
    let budget = SAMPLE_MAX_TOTAL;
    const parts: string[] = [];
    for (const [i, s] of chosen.entries()) {
      if (budget <= 500) break;
      const body = clip(s.content.trim(), Math.min(SAMPLE_MAX_EACH, budget));
      budget -= body.length;
      parts.push(`--- Bài mẫu ${i + 1}: ${s.title}${s.note ? ` (vì sao tốt: ${s.note})` : ''} ---\n${body}`);
    }
    if (parts.length) out.push('\n# Bài mẫu (học giọng văn, cách xưng hô, nhịp câu; KHÔNG chép lại nội dung)', ...parts);
  }
  return out.join('\n');
}

export interface ArticleCtx {
  title: string;
  contentType: string;
  primaryKeyword: string | null;
  brief: Brief;
  outline: string;
  text: string;
}

function briefBlock(a: ArticleCtx): string {
  const ct = contentType(a.contentType);
  const b = a.brief;
  const out = [`Loại nội dung: ${ct.name}`, `Chủ đề / tiêu đề dự kiến: ${a.title}`];
  if (a.primaryKeyword) out.push(`Từ khóa chính: ${a.primaryKeyword}`);
  if (b.secondaryKeywords.trim()) out.push(`Từ khóa phụ: ${b.secondaryKeywords.trim()}`);
  if (b.goal.trim()) out.push(`Mục tiêu bài viết: ${b.goal.trim()}`);
  if (b.audience.trim()) out.push(`Người đọc của bài này: ${b.audience.trim()}`);
  if (b.angle.trim()) out.push(`Góc tiếp cận: ${b.angle.trim()}`);
  if (b.mustInclude.trim()) out.push(`Ý bắt buộc phải có: ${b.mustInclude.trim()}`);
  if (b.notes.trim()) out.push(`Ghi chú thêm: ${b.notes.trim()}`);
  out.push(`Độ dài mục tiêu: khoảng ${b.targetWords || ct.words} chữ`);
  out.push(`Cấu trúc gợi ý cho loại nội dung này: ${ct.structure}`);
  return out.join('\n');
}

export interface TaskInput {
  task: AiTask;
  article?: ArticleCtx;
  selection?: string;
  instruction?: string;
  samplesText?: string;
  /** Cho plan */
  plan?: { count: number; contentType?: string; projectInfo: string; existing: string[] };
}

/** Trả { user, json } cho từng nhiệm vụ. */
export function taskPrompt(t: TaskInput): { user: string; json: boolean } {
  const a = t.article;
  const extra = t.instruction?.trim() ? `\n\nYêu cầu thêm của người viết: ${t.instruction.trim()}` : '';
  switch (t.task) {
    case 'titles':
      return {
        json: false,
        user: `# Brief\n${briefBlock(a!)}\n\n# Nhiệm vụ\nĐề xuất 8 tiêu đề hấp dẫn, có hook, đúng giọng thương hiệu${a!.primaryKeyword ? ', chứa từ khóa chính' : ''}. Sau đó đề xuất 3 góc tiếp cận khác nhau (mỗi góc 1-2 câu).\nTrả về Markdown gồm 2 phần "## Tiêu đề" (danh sách đánh số) và "## Góc tiếp cận" (danh sách gạch đầu dòng). Không giải thích thêm.${extra}`,
      };
    case 'outline':
      return {
        json: false,
        user: `# Brief\n${briefBlock(a!)}\n\n# Nhiệm vụ\nLập dàn ý chi tiết cho bài viết. Trả về CHỈ dàn ý bằng Markdown: dòng đầu "# Tiêu đề bài", các mục chính "## ...", mục con "### ..." khi cần, dưới mỗi mục 1-3 gạch đầu dòng ý chính sẽ viết. Không viết nội dung bài, không giải thích.${extra}`,
      };
    case 'write_all':
      return {
        json: false,
        user: `# Brief\n${briefBlock(a!)}\n\n# Dàn ý đã chốt\n${a!.outline.trim() || '(chưa có dàn ý: tự lập dàn ý hợp lý rồi viết)'}\n\n# Nhiệm vụ\nViết bài hoàn chỉnh theo đúng dàn ý, đúng giọng văn và mọi quy tắc ở trên. Trả về CHỈ nội dung bài bằng Markdown: dòng đầu là tiêu đề "# ...", các mục dùng "##"/"###", đoạn văn ngắn, có thể dùng danh sách và **in đậm** ý quan trọng. Không thêm lời dẫn hay giải thích ngoài bài.${extra}`,
      };
    case 'write_section':
      return {
        json: false,
        user: `# Brief\n${briefBlock(a!)}\n\n# Dàn ý\n${a!.outline.trim()}\n\n# Phần bài đã viết\n${clip(a!.text.trim() || '(chưa có)', ARTICLE_MAX)}\n\n# Nhiệm vụ\nViết nội dung cho mục: "${t.selection?.trim()}". Nối mạch với phần đã viết, không lặp ý. Trả về Markdown bắt đầu bằng dòng tiêu đề mục ("## ..." hoặc "### ..."), không giải thích.${extra}`,
      };
    case 'rewrite':
      return {
        json: false,
        user: `${a ? `# Bối cảnh bài viết\nTiêu đề: ${a.title}${a.primaryKeyword ? `\nTừ khóa chính: ${a.primaryKeyword}` : ''}\n\n` : ''}# Đoạn cần sửa\n${t.selection?.trim()}\n\n# Yêu cầu\n${t.instruction?.trim() || 'Viết lại cho hay hơn.'}\n\nChỉ trả về đoạn đã viết lại (Markdown nếu đoạn gốc có tiêu đề/danh sách), không giải thích, không thêm dấu ngoặc kép bao quanh.`,
      };
    case 'fix':
      return {
        json: false,
        user: `# Bài viết (Markdown)
${clip(t.selection?.trim() ?? '', ARTICLE_MAX)}

# Lỗi cần sửa
${t.instruction?.trim()}

# Nhiệm vụ
Sửa đúng các lỗi trên (bỏ từ cấm, thêm câu bắt buộc, viết đúng thuật ngữ…), giữ nguyên phần còn lại, giữ cấu trúc Markdown và giọng văn. Trả về CHỈ toàn bộ bài đã sửa bằng Markdown, không giải thích.`,
      };
    case 'meta':
      return {
        json: true,
        user: `# Bài viết\nTiêu đề: ${a!.title}${a!.primaryKeyword ? `\nTừ khóa chính: ${a!.primaryKeyword}` : ''}\n\n${clip(a!.text.trim(), 12000)}\n\n# Nhiệm vụ\nViết meta title (50-60 ký tự, có từ khóa chính ở đầu nếu tự nhiên) và meta description (140-160 ký tự, có lợi ích + lời kêu gọi). Trả về JSON đúng dạng: {"metaTitle": "...", "metaDescription": "...", "sapo": "đoạn mở đầu 2-3 câu"}`,
      };
    case 'review':
      return {
        json: true,
        user: `# Bài cần kiểm tra\nTiêu đề: ${a!.title}\n\n${clip(a!.text.trim(), ARTICLE_MAX)}\n\n# Nhiệm vụ\nBạn là biên tập viên khó tính. Đối chiếu bài với giọng văn, quy tắc bắt buộc, thuật ngữ và brief ở trên. Tìm câu lệch giọng, vi phạm quy tắc, sai thuật ngữ, thông tin có vẻ bịa, lỗi chính tả. Trả về JSON đúng dạng:\n{"score": số 0-100 mức phù hợp giọng thương hiệu, "summary": "nhận xét chung 1-2 câu", "issues": [{"quote": "trích nguyên văn câu có vấn đề", "problem": "vấn đề", "suggestion": "câu đề xuất sửa"}]}\nTối đa 15 vấn đề, quan trọng nhất trước. Không có vấn đề thì issues là [].\n\n# Brief\n${briefBlock(a!)}`,
      };
    case 'plan': {
      const p = t.plan!;
      const types = (p.contentType ? CONTENT_TYPES.filter((c) => c.id === p.contentType) : CONTENT_TYPES).map((c) => `- ${c.id}: ${c.name} (~${c.words} chữ)`).join('\n');
      const existing = p.existing.length ? p.existing.map((x) => `- ${x}`).join('\n') : '(chưa có)';
      return {
        json: true,
        user: `# Dự án
${p.projectInfo}

# Yêu cầu, mong muốn, từ khóa của người lập kế hoạch
${t.instruction?.trim() || '(không có: tự đề xuất dựa trên thương hiệu và dự án ở trên)'}

# Loại nội dung được dùng (ghi đúng mã)
${types}

# Bài đã có trong dự án (KHÔNG đề xuất trùng hoặc gần trùng)
${existing}

# Nhiệm vụ
Bạn là chuyên gia chiến lược nội dung và SEO. Phân tích yêu cầu trên: xác định các nhóm chủ đề (pillar / topic cluster), ý định tìm kiếm của người đọc, hành trình từ tìm hiểu đến mua. Đề xuất ĐÚNG ${p.count} bài cần viết, phủ đều các nhóm chủ đề, không trùng ý nhau, sắp theo thứ tự nên viết trước.
Mỗi bài có: tiêu đề hấp dẫn (chứa từ khóa chính một cách tự nhiên), 1 từ khóa chính, 3-6 từ khóa phụ / từ khóa dài liên quan, loại nội dung, ý định tìm kiếm (một trong: thông tin, so sánh, mua hàng, điều hướng), nhóm chủ đề, góc tiếp cận 1-2 câu, mục tiêu bài 1 câu, độ ưu tiên 1-3 (1 = cao nhất).
Từ khóa viết như người dùng thật gõ tìm kiếm, tiếng Việt có dấu. KHÔNG bịa số liệu lượt tìm kiếm hay độ khó.
Trả về JSON đúng dạng:
{"summary": "phân tích ngắn 2-4 câu: các nhóm chủ đề và chiến lược", "articles": [{"title": "...", "primaryKeyword": "...", "secondaryKeywords": ["..."], "contentType": "mã loại nội dung", "intent": "thông tin", "pillar": "tên nhóm chủ đề", "angle": "...", "goal": "...", "priority": 1}]}`,
      };
    }
    case 'brand_from_samples':
      return {
        json: true,
        user: `# Các bài viết cũ của thương hiệu\n${clip(t.samplesText ?? '', 30000)}\n\n# Nhiệm vụ\nPhân tích giọng văn của các bài trên và đề xuất bộ nhận diện nội dung. Trả về JSON đúng dạng:\n{"voice": "mô tả giọng văn 3-5 câu", "formality": 1-5 (1 rất trang trọng, 5 rất thân mật), "expertise": 1-5 (1 rất phổ thông, 5 rất chuyên sâu), "humor": 1-5 (1 rất nghiêm túc, 5 hài hước), "pronoun": "cách xưng hô", "audience": "chân dung người đọc", "usp": "thông điệp chính lặp lại", "ctas": "các CTA hay dùng", "rules": ["quy tắc viết rút ra, mỗi quy tắc 1 câu"], "terms": ["thuật ngữ / tên riêng được viết theo cách cố định"]}`,
      };
  }
}

/** Nhiệm vụ phụ dùng model rẻ (fast model) nếu có. */
export const FAST_TASKS: AiTask[] = ['titles', 'meta'];
