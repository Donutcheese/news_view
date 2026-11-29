class SourceSeed {
  const SourceSeed({
    required this.id,
    required this.title,
    required this.url,
    required this.domain,
    required this.language,
    required this.category,
  });

  factory SourceSeed.fromJson(Map<String, dynamic> json) {
    return SourceSeed(
      id: json['id'] as String,
      title: json['title'] as String,
      url: json['url'] as String,
      domain: json['domain'] as String,
      language: json['language'] as String? ?? 'en',
      category: json['category'] as String,
    );
  }

  final String id;
  final String title;
  final String url;
  final String domain;
  final String language;
  final String category;
}