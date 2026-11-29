import 'package:flutter_test/flutter_test.dart';
import 'package:news_view/core/html_summary.dart';

void main() {
  test('stripHtmlToSummary 去掉标签', () {
    const raw = '<p>Hello <b>world</b></p>';
    expect(stripHtmlToSummary(raw), 'Hello world');
  });
}