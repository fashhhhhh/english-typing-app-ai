import {
  BarChart3, BookMarked, BookOpen, Keyboard, Library, Newspaper,
  Settings, WandSparkles, MessagesSquare,
} from 'lucide-react';

export const navGroups = [
  { label: '练习', links: [
    { to: '/practice', label: '单词练习', icon: Keyboard },
    { to: '/articles', label: '文章练习', icon: Newspaper },
    { to: '/wrongbook', label: '错词本', icon: BookMarked },
    { to: '/stats', label: '学习统计', icon: BarChart3 },
  ] },
  { label: 'AI 工具', links: [
    { to: '/studio', label: '个性化练习', icon: WandSparkles },
    { to: '/assistant', label: '学习助手', icon: MessagesSquare },
  ] },
  { label: '资料库', links: [
    { to: '/corpus', label: '单词库', icon: BookOpen },
    { to: '/article-library', label: '文章库', icon: Library },
  ] },
  { label: '', links: [{ to: '/settings', label: '设置', icon: Settings }] },
];

const navLinks = navGroups.flatMap(group => group.links);
export function currentLink(pathname: string) {
  if (pathname.startsWith('/context/')) pathname = '/articles';
  return navLinks.find(link => pathname === link.to || pathname.startsWith(link.to + '/'));
}
