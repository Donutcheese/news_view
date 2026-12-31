export type ZhFontId = 'lxgw-wenkai' | 'noto-sans' | 'noto-serif' | 'system';
export type EnFontId =
  | 'dm-sans'
  | 'jetbrains-mono'
  | 'fira-code'
  | 'ibm-plex-mono'
  | 'source-code-pro';

export interface FontOption<T extends string> {
  id: T;
  label: string;
  sample: string;
  cssFamily: string;
  description: string;
}

export const ZH_FONT_OPTIONS: FontOption<ZhFontId>[] = [
  {
    id: 'lxgw-wenkai',
    label: '霞鹜文楷',
    sample: '落霞与孤鹜齐飞，秋水共长天一色。',
    cssFamily: '"LXGW WenKai Screen", "Noto Sans SC", system-ui, sans-serif',
    description: '开源人文楷体，屏幕长文阅读温润舒适',
  },
  {
    id: 'noto-sans',
    label: '思源黑体',
    sample: '清晰克制的现代无衬线中文字形。',
    cssFamily: '"Noto Sans SC", system-ui, -apple-system, sans-serif',
    description: '信息密度高、界面锐利平衡',
  },
  {
    id: 'noto-serif',
    label: '思源宋体',
    sample: '典雅庄重的刊物衬线阅读体验。',
    cssFamily: '"Noto Serif SC", "Songti SC", Georgia, serif',
    description: '适合深度报道与长篇评述',
  },
  {
    id: 'system',
    label: '系统默认',
    sample: '跟随设备的原生系统字体渲染。',
    cssFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
    description: '零额外加载，切换最快',
  },
];

export const EN_FONT_OPTIONS: FontOption<EnFontId>[] = [
  {
    id: 'dm-sans',
    label: 'DM Sans',
    sample: 'Clean editorial prose · 2026',
    cssFamily: '"DM Sans", system-ui, sans-serif',
    description: '现代几何无衬线（代码块默认 JetBrains Mono）',
  },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    sample: 'const fn = (x) => x !== null;',
    cssFamily: '"JetBrains Mono", ui-monospace, monospace',
    description: '主流编程字体，辨识度高、支持连字',
  },
  {
    id: 'fira-code',
    label: 'Fira Code',
    sample: 'if (a >= b && c === d) return a;',
    cssFamily: '"Fira Code", ui-monospace, monospace',
    description: '经典开源等宽，优雅符号连字',
  },
  {
    id: 'ibm-plex-mono',
    label: 'IBM Plex Mono',
    sample: 'sum_{i=1}^n (x_i -> y_i)',
    cssFamily: '"IBM Plex Mono", ui-monospace, monospace',
    description: '工业精密感强，数字与公式对齐清晰',
  },
  {
    id: 'source-code-pro',
    label: 'Source Code Pro',
    sample: 'def solve(A, b): return A @ b',
    cssFamily: '"Source Code Pro", ui-monospace, monospace',
    description: 'Adobe 开源编程字体，字腔宽松耐看',
  },
];

export function getZhFont(id: ZhFontId): FontOption<ZhFontId> {
  return ZH_FONT_OPTIONS.find((f) => f.id === id) ?? ZH_FONT_OPTIONS[1];
}

export function getEnFont(id: EnFontId): FontOption<EnFontId> {
  return EN_FONT_OPTIONS.find((f) => f.id === id) ?? EN_FONT_OPTIONS[0];
}

export function getCodeFontFamily(enId: EnFontId): string {
  if (enId === 'dm-sans') {
    return '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  }
  return getEnFont(enId).cssFamily;
}
