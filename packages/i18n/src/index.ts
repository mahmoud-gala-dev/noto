export type Locale = 'en' | 'ar';

export type Direction = 'ltr' | 'rtl';

export const LOCALES: readonly Locale[] = ['en', 'ar'] as const;

export const directionFor = (locale: Locale): Direction => (locale === 'ar' ? 'rtl' : 'ltr');

export const localeLabel = (locale: Locale): string => (locale === 'ar' ? 'العربية' : 'English');

type Catalogue = Record<string, string>;

const en: Catalogue = {
  'app.name': 'NOTO',
  'app.tagline': 'Notes, rich text and code',
  'menu.file': 'File',
  'menu.view': 'View',
  'menu.help': 'Help',
  'action.newDocument': 'New document',
  'action.saveNow': 'Save now',
  'action.closeTab': 'Close tab',
  'action.language': 'Language',
  'action.theme': 'Theme',
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'theme.system': 'System',
  'status.saved': 'Saved',
  'status.saving': 'Saving…',
  'status.unsaved': 'Unsaved changes',
  'status.words': 'words',
  'status.lines': 'lines',
  'status.rev': 'rev',
  'status.local': 'Local only',
  'status.engine': 'Storage',
  'empty.title': 'No document open',
  'empty.hint': 'Create a document to start writing.',
  'about.title': 'About NOTO',
  'about.body': 'NOTO is a local-first notes, rich text and code editor. Phase 1 foundation: documents, tabs, storage on desktop and web.',
  'doc.untitled': 'Untitled',
  'action.tabList': 'Tabs',
  'action.pin': 'Pin tab',
  'action.unpin': 'Unpin tab',
  'action.pinned': 'pinned tabs',
  'action.closeOthers': 'Close other tabs',
  'action.closeToRight': 'Close tabs to the right',
  'action.reopenClosed': 'Reopen closed tab',
  'action.rename': 'Rename',
  'action.duplicate': 'Duplicate',
  'action.wordWrap': 'Word wrap',
  'action.newGroup': 'New group',
  'action.pinGroup': 'Pin group',
  'action.unpinGroup': 'Unpin group',
  'action.deleteGroup': 'Delete group',
  'action.groupColor': 'Group colour',
  'action.collapseGroup': 'Collapse group',
  'action.expandGroup': 'Expand group',
  'group.default': 'Default',
  'action.moveToGroup': 'Move to group',
  'action.ungroup': 'Remove from group',
  'action.selectAll': 'Select all',
  'action.copy': 'Copy',
  'action.cut': 'Cut',
  'action.changeEditorType': 'Rich text or code',
  'action.cancel': 'Cancel',
  'action.continue': 'Switch anyway',
  'confirm.switchRich.title': 'Switch to rich text?',
  'confirm.switchRich.body':
    'The rich editor cannot represent everything in this text ({reasons}). Switching simplifies those parts and updates the text to match the rich view.',
  'richLoss.heading': 'headings deeper than level 3',
  'richLoss.table': 'tables',
  'richLoss.image': 'images',
  'richLoss.task': 'task list items',
  'richLoss.nestedList': 'nested lists',
};

const ar: Catalogue = {
  'app.name': 'نوتو',
  'app.tagline': 'ملاحظات ونصوص غنية وكود',
  'menu.file': 'ملف',
  'menu.view': 'عرض',
  'menu.help': 'مساعدة',
  'action.newDocument': 'مستند جديد',
  'action.saveNow': 'احفظ الآن',
  'action.closeTab': 'إغلاق التبويب',
  'action.language': 'اللغة',
  'action.theme': 'المظهر',
  'theme.light': 'فاتح',
  'theme.dark': 'داكن',
  'theme.system': 'النظام',
  'status.saved': 'محفوظ',
  'status.saving': 'بيتحفظ…',
  'status.unsaved': 'تغييرات غير محفوظة',
  'status.words': 'كلمة',
  'status.lines': 'سطر',
  'status.rev': 'نسخة',
  'status.local': 'محلي فقط',
  'status.engine': 'التخزين',
  'empty.title': 'مفيش مستند مفتوح',
  'empty.hint': 'اعمل مستند عشان تبدأ تكتب.',
  'about.title': 'عن نوتو',
  'about.body': 'نوتو محرر ملاحظات ونصوص غنية وكود، شغال محلياً. مرحلة ١: المستندات والتبويبات والتخزين على الديسكتوب والويب.',
  'doc.untitled': 'بدون عنوان',
  'action.tabList': 'التبويبات',
  'action.pin': 'ثبّت التبويب',
  'action.unpin': 'ألغِ التثبيت',
  'action.pinned': 'تبويبات مثبتة',
  'action.closeOthers': 'اقفل التبويبات التانية',
  'action.closeToRight': 'اقفل اللي على اليمين',
  'action.reopenClosed': 'رجّع التبويب اللي اتقفل',
  'action.rename': 'غيّر الاسم',
  'action.duplicate': 'انسخ',
  'action.wordWrap': 'التفاف السطور',
  'action.newGroup': 'مجموعة جديدة',
  'action.pinGroup': 'ثبّت المجموعة',
  'action.unpinGroup': 'ألغِ تثبيت المجموعة',
  'action.deleteGroup': 'احذف المجموعة',
  'action.groupColor': 'لون المجموعة',
  'action.collapseGroup': 'اطوِ المجموعة',
  'action.expandGroup': 'افرد المجموعة',
  'group.default': 'الافتراضية',
  'action.moveToGroup': 'انقل لمجموعة',
  'action.ungroup': 'شيله من المجموعة',
  'action.selectAll': 'حدد الكل',
  'action.copy': 'انسخ',
  'action.cut': 'قص',
  'action.changeEditorType': 'نص غني أو كود',
  'action.cancel': 'إلغاء',
  'action.continue': 'حوّل برضه',
  'confirm.switchRich.title': 'تحويل لنص غني؟',
  'confirm.switchRich.body':
    'محرر النص الغني مش بيمثل كل حاجة في النص ده ({reasons}). التحويل هيبسط الأجزاء دي والنص هيتحدّث على شكله في وضع النص الغني.',
  'richLoss.heading': 'عناوين أعمق من المستوى ٣',
  'richLoss.table': 'جداول',
  'richLoss.image': 'صور',
  'richLoss.task': 'عناصر مهام',
  'richLoss.nestedList': 'قوائم متداخلة',
};

const catalogues: Record<Locale, Catalogue> = { en, ar };

export type Translator = (key: string, params?: Record<string, string | number>) => string;

export function createTranslator(locale: Locale): Translator {
  const catalogue = catalogues[locale];
  return (key, params) => {
    const template = catalogue[key] ?? catalogues.en[key] ?? key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`));
  };
}

export const catalogueFor = (locale: Locale): Catalogue => ({ ...catalogues[locale] });
