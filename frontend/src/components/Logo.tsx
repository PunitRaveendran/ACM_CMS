export default function Logo({ className = "w-44" }: { className?: string }) {
  return (
    <div className="flex flex-col items-start select-none">
      <div className={`overflow-hidden rounded-xl bg-surface border border-hairline p-2 ${className}`}>
        <img src="/logo.png" alt="ACM Student Chapter" className="block h-auto w-full" draggable={false} />
      </div>
      <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-secondary">
        ACM STUDENT CHAPTER
      </p>
    </div>
  );
}
