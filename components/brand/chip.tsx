export function Chip({ title, value, className }: { title: string; value: string; className: string }) {
  return (
    <div
      className={`absolute z-10 rounded-xl bg-popover px-3 py-2 text-center text-[12px] leading-[15px] xl:min-w-[90px] xl:text-[14px] xl:leading-4 font-semibold text-popover-foreground shadow-[0_6px_20px_rgba(0,0,0,0.12)] ${className}`}
    >
      {title}
      <br />
      {value}
    </div>
  );
}
