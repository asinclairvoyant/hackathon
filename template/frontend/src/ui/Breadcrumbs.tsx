type Crumb = { label: string; href?: string };

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return <nav aria-label="Breadcrumb" className="text-sm text-gray-600">
    <ol className="flex flex-wrap items-center gap-2">
      {items.map((item, index) => <li key={`${item.href || item.label}-${index}`} className="flex items-center gap-2">
        {index > 0 && <span aria-hidden="true">/</span>}
        {item.href && index < items.length - 1
          ? <a href={item.href} className="text-blue-700 hover:underline">{item.label}</a>
          : <span aria-current={index === items.length - 1 ? 'page' : undefined}>{item.label}</span>}
      </li>)}
    </ol>
  </nav>;
}
