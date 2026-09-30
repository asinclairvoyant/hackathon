import { Button } from './Button';

type PaginationProps = {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
};

export function Pagination({ page, pageSize, totalItems, onPageChange }: PaginationProps) {
  const safeSize = Math.max(1, pageSize);
  const pageCount = Math.max(1, Math.ceil(totalItems / safeSize));
  const current = Math.min(Math.max(1, page), pageCount);
  return <nav aria-label="Pagination" className="flex items-center justify-between gap-3">
    <Button size="sm" disabled={current <= 1} onClick={() => onPageChange(current - 1)}>Previous</Button>
    <span className="text-sm text-gray-700" aria-live="polite">Page {current} of {pageCount}</span>
    <Button size="sm" disabled={current >= pageCount} onClick={() => onPageChange(current + 1)}>Next</Button>
  </nav>;
}
