import type { ReactNode } from 'react';
import { EmptyState } from './Feedback';

export type TableColumn<T> = {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
};

type DataTableProps<T> = {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  emptyTitle: string;
  caption?: string;
};

export function DataTable<T>({ columns, rows, rowKey, emptyTitle, caption }: DataTableProps<T>) {
  if (!rows.length) return <EmptyState title={emptyTitle} />;
  return <div className="overflow-x-auto rounded-lg border border-gray-200">
    <table className="w-full border-collapse text-left text-sm">
      {caption && <caption className="sr-only">{caption}</caption>}
      <thead className="bg-gray-50 text-gray-700">
        <tr>{columns.map((column) => <th key={column.key} scope="col" className="px-4 py-3 font-semibold">
          {column.header}
        </th>)}</tr>
      </thead>
      <tbody className="divide-y divide-gray-200">
        {rows.map((row) => <tr key={rowKey(row)}>
          {columns.map((column) => <td key={column.key} className="px-4 py-3 text-gray-900">
            {column.render(row)}
          </td>)}
        </tr>)}
      </tbody>
    </table>
  </div>;
}
