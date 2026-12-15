// SPDX-License-Identifier: GPL-3.0-or-later
// AI mẫu cài sẵn: thêm một lần, chưa có key thì không dùng được và báo rõ.
import { describe, expect, it } from 'vitest';
import { AI_PRESETS } from '@ch/shared';
import { resolveProvider, seedAiPresets } from '../apps/server/src/ai/providers.ts';
import { fakeOpenAI, makeApp, setupOwner } from './helpers.ts';

describe('AI presets', () => {
  it('seeds keyless presets once, skips them for automatic choice, explains missing key', async () => {
    const t = await makeApp();
    const owner = await setupOwner(t.app);

    expect(seedAiPresets(t.ctx)).toBe(AI_PRESETS.length);
    expect(seedAiPresets(t.ctx)).toBe(0); // chỉ một lần, kể cả khi quản trị đã xóa bớt

    const list = await owner.ok('GET', '/ai/providers');
    expect(list).toHaveLength(AI_PRESETS.length);
    for (const p of list) {
      expect(p.usable).toBe(false);
      expect(p.keyHint).toBeNull();
      expect(p.models).toHaveLength(2);
    }
    expect(list.filter((p: any) => p.isDefault)).toHaveLength(1);

    // Chưa có key: tự động báo chưa cấu hình; chọn đích danh thì báo tên AI thiếu key
    expect(() => resolveProvider(t.ctx)).toThrow(/Chưa cấu hình AI/);
    const claude = list.find((p: any) => p.name === 'Claude (Anthropic)');
    expect(() => resolveProvider(t.ctx, claude.id)).toThrow(/Claude \(Anthropic\) chưa có API key/);

    // Quản trị nhập key cho một AI → AI đó dùng được (dù không phải mặc định)
    const upd = await owner.ok('PUT', `/ai/providers/${claude.id}`, {
      kind: claude.kind,
      name: claude.name,
      apiKey: 'sk-ant-test-9999',
      baseUrl: claude.baseUrl,
      defaultModel: claude.defaultModel,
      fastModel: claude.fastModel,
      isDefault: false,
    });
    expect(upd.usable).toBe(true);
    expect(resolveProvider(t.ctx).row.id).toBe(claude.id);

    // Ollama trên máy: không cần key vẫn dùng được
    const fake = await fakeOpenAI(() => 'ok');
    try {
      const local = await owner.ok('POST', '/ai/providers', { kind: 'openai_compatible', name: 'Ollama', baseUrl: fake.url, defaultModel: 'llama' });
      expect(local.usable).toBe(true);
    } finally {
      await fake.close();
    }
    await t.app.close();
  });
});
