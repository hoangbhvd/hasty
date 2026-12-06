import Link from "next/link";

const label = (date: string, where: string) => `Tạo booking từ ngày ${date.slice(8)}/${date.slice(5, 7)} · ${where}`;

/** Ô trống trên lịch dạng cột: bấm cả ô để tạo booking (dấu + như lịch tháng). */
export function AddCell({ href, date, where, style, className }: { href: string; date: string; where: string; style: React.CSSProperties; className: string }) {
  return (
    <Link href={href} prefetch={false} aria-label={label(date, where)} style={style}
      className={`${className} group flex items-center justify-center hover:bg-primary/25 focus-visible:bg-primary/25`}>
      <span aria-hidden className="text-lg leading-none font-bold opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60 max-md:opacity-25">+</span>
    </Link>
  );
}

/** Nút + nhỏ ở góc ô đã có booking (cơ sở còn căn / phòng khác, hoặc cần ghi thêm). */
export function AddCorner({ href, date, where, style }: { href: string; date: string; where: string; style: React.CSSProperties }) {
  return (
    <Link href={href} prefetch={false} aria-label={label(date, where)} style={style}
      className="z-[3] m-0.5 grid size-5 place-items-center self-start justify-self-end rounded border border-black bg-white text-sm leading-none font-bold text-black hover:bg-primary">+</Link>
  );
}
