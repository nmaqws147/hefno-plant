const SITE_URL = 'https://hefnoplant.site';

const LABEL_MAP = {
  'knowledge-base': 'قاعدة المعرفة',
  'diagnose': 'تشخيص الأمراض',
  'weather': 'الطقس الزراعي',
  'program-planner': 'مخطط البرامج الزراعية',
  'calendar': 'التقويم الزراعي',
  'plant-elements': 'العناصر الغذائية',
  'fertilizer': 'الأسمدة',
  'soil-irri': 'التربة والري',
  'weeds': 'الحشائش',
  'plants-crops': 'النباتات والمحاصيل',
  'academic': 'المصطلحات الأكاديمية',
  'food-safety': 'سلامة الغذاء',
  'honey-bees': 'نحل العسل',
  'diseases': 'الأمراض',
  'bacteria': 'الأمراض البكتيرية',
  'viruses': 'الأمراض الفيروسية',
  'nematodes': 'النيماتودا',
  'parasitic_plants': 'النباتات المتطفلة',
  'physiological_disorders': 'الاضطرابات الفسيولوجية',
  'fungi': 'الفطريات',
  'oomy': 'فطريات البياض الزغبي',
  'zygo': 'الفطريات الاقترانية',
  'asco': 'الفطريات الزقية',
  'basi': 'الفطريات الدعامية',
  'insects': 'الحشرات',
  'public-health-pests': 'آفات الصحة العامة',
  'nematoda': 'النيماتودا',
  'pesticides': 'المبيدات',
  'resources': 'الموارد',
  'blog': 'المدونة',
  'books': 'الكتب',
  'about': 'حول المنصة',
  'privacy': 'سياسة الخصوصية',
  'terms': 'الشروط والأحكام',
};

function segmentLabel(seg) {
  return LABEL_MAP[seg] || seg.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toLocaleUpperCase('ar'));
}

/**
 * BreadcrumbList for an internal path. `labels` optionally overrides the
 * segment-derived name (e.g. a book slug rendered as its title).
 */
export function makeBreadcrumbs(path, labels = {}) {
  if (!path || path === '/') return null;
  const segments = path.split('/').filter(Boolean);
  const items = [
    { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL },
  ];
  let accumulated = '';
  segments.forEach((seg, i) => {
    accumulated += '/' + seg;
    items.push({
      '@type': 'ListItem',
      position: i + 2,
      name: labels[seg] || segmentLabel(seg),
      item: `${SITE_URL}${accumulated}`,
    });
  });
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items,
  };
}

export function makeWebApp(name, url, desc) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name,
    url: `${SITE_URL}${url}`,
    description: desc,
    applicationCategory: 'Multimedia',
    operatingSystem: 'All',
    inLanguage: 'ar',
  };
}

export function makeFAQ(questions) {
  if (!questions || questions.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: questions.map(q => ({
      '@type': 'Question',
      name: q.q,
      acceptedAnswer: { '@type': 'Answer', text: q.a },
    })),
  };
}

export function makeCollection(name, url, desc) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    url: `${SITE_URL}${url}`,
    description: desc,
    inLanguage: 'ar',
  };
}

/** schema.org Book for a published book's detail page. */
export function makeBook(book) {
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Book',
    name: book.title,
    url: `${SITE_URL}/books/${book.slug}`,
    inLanguage: 'ar',
    bookFormat: 'https://schema.org/EBook',
  };
  if (book.author) ld.author = { '@type': 'Person', name: book.author };
  if (book.description) ld.description = book.description;
  if (book.cover_url && book.cover_url.startsWith('https://')) ld.image = book.cover_url;
  if (book.created_at) ld.datePublished = book.created_at.substring(0, 10);
  if (book.file_type) ld.encoding = { '@type': 'MediaObject', encodingFormat: book.file_type };
  return ld;
}
