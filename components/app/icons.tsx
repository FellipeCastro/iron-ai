import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Stroke({ d, ...props }: IconProps & { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d={d} />
    </svg>
  );
}

export const GripIcon = (props: IconProps) => <Stroke d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01" strokeWidth={3.2} {...props} />;
export const HomeIcon = (props: IconProps) => <Stroke d="M3.5 10.2c0-.7.3-1.3.9-1.7l6.4-4.8a2 2 0 0 1 2.4 0l6.4 4.8c.6.4.9 1 .9 1.7v8.3a2 2 0 0 1-2 2h-2a1.5 1.5 0 0 1-1.5-1.5v-2.4a3 3 0 0 0-6 0V19A1.5 1.5 0 0 1 7.5 20.5h-2a2 2 0 0 1-2-2Z" {...props} />;
export const DumbbellIcon = (props: IconProps) => <Stroke d="M8.8 12h6.4M6.8 5a2 2 0 0 1 2 2v10a2 2 0 0 1-4 0V7a2 2 0 0 1 2-2ZM17.2 5a2 2 0 0 1 2 2v10a2 2 0 0 1-4 0V7a2 2 0 0 1 2-2ZM1.8 9.8v4.4M22.2 9.8v4.4" {...props} />;
export const CalendarIcon = (props: IconProps) => <Stroke d="M5 6h14v14H5zM5 10h14M9 3v4M15 3v4" {...props} />;
export const BarsIcon = (props: IconProps) => <Stroke d="M8.8 20.5V4h6.4v16.5M8.8 10H2.5v10.5h19V12h-6.3" {...props} />;
export const GearIcon = (props: IconProps) => <Stroke d="M9.7 3Q9.8 1.5 12 1.5Q14.2 1.5 14.3 3Q14.4 4.5 15.9 5.3Q17.3 6.1 18.6 5.5Q20 4.8 21.1 6.8Q22.2 8.7 21 9.5Q19.7 10.4 19.7 12Q19.7 13.6 21 14.5Q22.2 15.3 21.1 17.2Q20 19.2 18.6 18.5Q17.3 17.9 15.9 18.7Q14.4 19.5 14.3 21Q14.2 22.5 12 22.5Q9.8 22.5 9.7 21Q9.6 19.5 8.1 18.7Q6.7 17.9 5.4 18.5Q4 19.2 2.9 17.2Q1.8 15.3 3 14.5Q4.3 13.6 4.3 12Q4.3 10.4 3 9.5Q1.8 8.7 2.9 6.8Q4 4.8 5.4 5.5Q6.7 6.1 8.1 5.3Q9.6 4.5 9.7 3ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" {...props} />;
export const PlusIcon = (props: IconProps) => <Stroke d="M12 5v14M5 12h14" {...props} />;
export const MinusIcon = (props: IconProps) => <Stroke d="M5 12h14" {...props} />;
export const ChevronUpIcon = (props: IconProps) => <Stroke d="m6 15 6-6 6 6" {...props} />;
export const ChevronLeftIcon = (props: IconProps) => <Stroke d="m15 6-6 6 6 6" {...props} />;
export const CheckIcon = (props: IconProps) => <Stroke d="m5 12 5 5L20 7" {...props} />;
export const SearchIcon = (props: IconProps) => <Stroke d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 2-4-4" {...props} />;
export const TrashIcon = (props: IconProps) => <Stroke d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" {...props} />;
export const CopyIcon = (props: IconProps) => <Stroke d="M9 9h11v11H9zM5 15H4V4h11v1" {...props} />;
export const PencilIcon = (props: IconProps) => <Stroke d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" {...props} />;
