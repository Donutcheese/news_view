import 'package:html/parser.dart' as html_parser;

/// 规则摘要：去掉 HTML 标签并截断，无 LLM。
String stripHtmlToSummary(String? raw, {int maxLen = 280}) {
  if (raw == null || raw.trim().isEmpty) return '';
  final text = html_parser.parseFragment(raw).text?.trim() ?? '';
  if (text.length <= maxLen) return text;
  return '${text.substring(0, maxLen)}…';
}