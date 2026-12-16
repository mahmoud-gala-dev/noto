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
  'status.rev': 'rev',
  'status.local': 'Local only',
  'status.engine': 'Storage',
  'empty.title': 'No document open',
  'empty.hint': 'Create a document to start writing.',
  'about.title': 'About NOTO',
  'about.body': 'NOTO is a local-first notes, rich text and code editor. Phase 1 foundation: documents, tabs, storage on desktop and web.',
  'doc.untitled': 'Untitled',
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
  'status.rev': 'نسخة',
  'status.local': 'محلي فقط',
  'status.engine': 'التخزين',
  'empty.title': 'مفيش مستند مفتوح',
  'empty.hint': 'اعمل مستند عشان تبدأ تكتب.',
  'about.title': 'عن نوتو',
  'about.body': 'نوتو محرر ملاحظات ونصوص غنية وكود، شغال محلياً. مرحلة ١: المستندات والتبويبات والتخزين على الديسكتوب والويب.',
  'doc.untitled': 'بدون عنوان',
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
