import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:news_view/features/feed/article_detail_page.dart';
import 'package:news_view/features/feed/feed_page.dart';
import 'package:news_view/features/home/home_shell.dart';
import 'package:news_view/features/notes/notes_page.dart';
import 'package:news_view/features/settings/settings_page.dart';

final _rootNavigatorKey = GlobalKey<NavigatorState>();

final appRouterProvider = Provider<GoRouter>((ref) {
  return GoRouter(
    navigatorKey: _rootNavigatorKey,
    initialLocation: '/feed/all',
    routes: [
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) {
          return HomeShell(navigationShell: navigationShell);
        },
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/feed/all',
                pageBuilder: (context, state) =>
                    const NoTransitionPage(child: FeedTabHost(category: null)),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/feed/ai',
                pageBuilder: (context, state) => const NoTransitionPage(
                  child: FeedTabHost(category: 'aiAgent'),
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/feed/power',
                pageBuilder: (context, state) => const NoTransitionPage(
                  child: FeedTabHost(category: 'powerProtection'),
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/feed/world',
                pageBuilder: (context, state) => const NoTransitionPage(
                  child: FeedTabHost(category: 'worldPolitics'),
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/notes',
                pageBuilder: (context, state) =>
                    const NoTransitionPage(child: NotesTabHost()),
              ),
            ],
          ),
        ],
      ),
      GoRoute(
        path: '/article/:id',
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) {
          final id = int.parse(state.pathParameters['id']!);
          return ArticleDetailPage(articleId: id);
        },
      ),
      GoRoute(
        path: '/settings',
        parentNavigatorKey: _rootNavigatorKey,
        builder: (context, state) => const SettingsPage(),
      ),
    ],
  );
});