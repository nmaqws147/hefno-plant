/**
 * File-metadata helpers shared by the public book pages.
 */

const BYTES_PER_UNIT = 1024;
const UNITS = ['B', 'KB', 'MB', 'GB'];

/** Human-readable file size: 2048 → '2 KB', 2097152 → '2 MB'. */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(BYTES_PER_UNIT)), UNITS.length - 1);
  const value = bytes / BYTES_PER_UNIT ** unit;
  const rounded = unit === 0 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${UNITS[unit]}`;
}

const TYPE_LABELS = {
  'application/pdf': 'PDF',
  'application/epub+zip': 'EPUB',
  'application/msword': 'DOC',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'application/vnd.oasis.opendocument.text': 'ODT',
  'text/plain': 'TXT',
  'application/zip': 'ZIP',
  'application/x-zip-compressed': 'ZIP',
};

/** Short badge label for a known content type; '' when unknown. */
export function typeLabel(fileType) {
  if (!fileType) return '';
  return TYPE_LABELS[fileType] || '';
}
